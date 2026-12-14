"""Stateless, deterministic transaction and duplicate scoring."""

from __future__ import annotations

import re
import unicodedata
from decimal import ROUND_HALF_UP, Decimal

from app.schemas.models import (
    AccountingEntryIn,
    AccountTransactionIn,
    DuplicateEntryIn,
    DuplicateEntryRefOut,
    DuplicateGroupOut,
    DuplicatesIn,
    DuplicatesOut,
    MatchCandidateOut,
    MatchIn,
    MatchOut,
    MatchScoreBreakdown,
    ScoreBreakdown,
)

MATCH_THRESHOLD = 75
_DUPLICATE_AMOUNT_TOLERANCE = Decimal("0.01")
_TOKEN_PATTERN = re.compile(r"[^\W_]+", re.UNICODE)


class Service:
    """Calculates suggestions only; it never reads or writes a database."""

    def match(self, payload: MatchIn) -> MatchOut:
        transaction = payload.transaction
        ranked = [
            self._score_match(transaction, candidate)
            for candidate in payload.candidates
        ]
        ranked.sort(
            key=lambda result: (
                -result.score,
                not result.eligible,
                abs((result.entry_date - transaction.occurred_on).days),
                str(result.id),
            )
        )
        return MatchOut(
            transactionId=transaction.id,
            candidates=ranked[: payload.max_results],
            threshold=MATCH_THRESHOLD,
        )

    def duplicates(self, payload: DuplicatesIn) -> DuplicatesOut:
        entries = sorted(
            payload.entries,
            key=lambda entry: (entry.entry_date, str(entry.id)),
        )
        # A disjoint set collects pairwise duplicate recommendations without
        # retaining an unbounded pair list or relying on input order.
        parents = list(range(len(entries)))
        edge_scores: dict[tuple[int, int], tuple[int, dict[str, int], list[str]]] = {}

        def find(index: int) -> int:
            while parents[index] != index:
                parents[index] = parents[parents[index]]
                index = parents[index]
            return index

        for left_index, left in enumerate(entries):
            for right_index in range(left_index + 1, len(entries)):
                right = entries[right_index]
                if (right.entry_date - left.entry_date).days > 1:
                    break
                score, breakdown, reasons, eligible = self._score_duplicate_pair(
                    left, right, payload.min_score
                )
                if not eligible:
                    continue
                edge_scores[(left_index, right_index)] = (
                    score,
                    breakdown,
                    reasons,
                )
                left_root, right_root = find(left_index), find(right_index)
                if left_root != right_root:
                    parents[max(left_root, right_root)] = min(left_root, right_root)

        components: dict[int, list[int]] = {}
        for index in range(len(entries)):
            root = find(index)
            components.setdefault(root, []).append(index)

        component_edges: dict[int, list[tuple[int, dict[str, int], list[str]]]] = {}
        for (left_index, _), edge in edge_scores.items():
            component_edges.setdefault(find(left_index), []).append(edge)

        groups: list[DuplicateGroupOut] = []
        for indices in components.values():
            if len(indices) < 2:
                continue
            edges = component_edges.get(find(indices[0]), [])
            if not edges:
                continue
            representative = entries[indices[0]]
            lowest_scoring_edge = min(
                edges,
                key=lambda edge: (
                    edge[0],
                    tuple(
                        edge[1][name]
                        for name in ("amount", "date", "label", "party", "direction")
                    ),
                    edge[2],
                ),
            )
            score, breakdown, _ = lowest_scoring_edge
            reasons = sorted({reason for edge in edges for reason in edge[2]})
            group_entries = [entries[index] for index in indices]
            groups.append(
                DuplicateGroupOut(
                    kind=representative.kind,
                    amount=_canonical_amount(representative.amount),
                    currency=representative.currency,
                    partyId=representative.party_id,
                    count=len(group_entries),
                    entries=[_duplicate_entry_ref(entry) for entry in group_entries],
                    score=score,
                    threshold=payload.min_score,
                    scoreBreakdown=ScoreBreakdown(**breakdown),
                    reasons=reasons,
                )
            )

        groups.sort(
            key=lambda group: (
                -group.score,
                group.entries[0].entry_date,
                str(group.entries[0].id),
            )
        )
        return DuplicatesOut(
            groups=groups,
            totalGroups=len(groups),
            totalEntries=sum(group.count for group in groups),
        )

    @staticmethod
    def _score_match(
        transaction: AccountTransactionIn, candidate: AccountingEntryIn
    ) -> MatchCandidateOut:
        amount = Decimal(transaction.amount).copy_abs()
        candidate_amount = Decimal(candidate.amount)
        amount_difference = abs(amount - candidate_amount)
        date_difference = abs((candidate.entry_date - transaction.occurred_on).days)
        expected_kind = "income" if Decimal(transaction.amount) > 0 else "expense"

        reasons: list[str] = []
        zero_breakdown = {"amount": 0, "date": 0, "label": 0, "direction": 0}
        if candidate.currency != transaction.currency:
            reasons.append(
                f"Currency mismatch: {transaction.currency} versus {candidate.currency}."
            )
            breakdown = zero_breakdown
        elif candidate.kind != expected_kind:
            reasons.append(
                f"Direction mismatch: transaction implies {expected_kind}, "
                f"entry is {candidate.kind}."
            )
            breakdown = zero_breakdown
        elif candidate.status != "validated":
            reasons.append(f"Entry status is {candidate.status}, not validated.")
            breakdown = zero_breakdown
        else:
            breakdown = {
                "amount": _amount_score(amount_difference, amount),
                "date": _date_score(date_difference),
                "label": _label_score(
                    transaction.description, candidate.description, 25
                ),
                "direction": 10,
            }
            reasons.extend(_amount_reason(amount_difference, "transaction", "entry"))
            reasons.extend(_date_reason(date_difference))
            reasons.extend(
                _label_reason(transaction.description, candidate.description)
            )
            reasons.append(f"Direction matches ({expected_kind}).")
            if amount_difference != 0:
                reasons.append(
                    "Amounts are not equal; this candidate cannot be linked "
                    "because the ledger requires an exact amount."
                )

        score = sum(breakdown.values())
        eligible = (
            transaction.match_status == "unmatched"
            and candidate.currency == transaction.currency
            and candidate.kind == expected_kind
            and candidate.status == "validated"
            and amount_difference == 0
            and date_difference <= 7
            and score >= MATCH_THRESHOLD
        )
        if transaction.match_status == "matched":
            reasons.append("Transaction is already matched.")
        elif transaction.match_status == "ignored":
            reasons.append(
                "Transaction is ignored; only unmatched transactions can be recommended."
            )
        if not eligible and not any("cannot be linked" in reason for reason in reasons):
            reasons.append("Candidate does not meet the recommendation requirements.")
        return MatchCandidateOut(
            id=candidate.id,
            entryNumber=candidate.entry_number,
            entryDate=candidate.entry_date,
            amount=_canonical_amount(candidate.amount),
            currency=candidate.currency,
            kind=candidate.kind,
            score=score,
            threshold=MATCH_THRESHOLD,
            eligible=eligible,
            scoreBreakdown=MatchScoreBreakdown(**breakdown),
            reasons=reasons,
        )

    @staticmethod
    def _score_duplicate_pair(
        left: DuplicateEntryIn, right: DuplicateEntryIn, threshold: int
    ) -> tuple[int, dict[str, int], list[str], bool]:
        amount_difference = abs(Decimal(left.amount) - Decimal(right.amount))
        date_difference = abs((right.entry_date - left.entry_date).days)
        reasons: list[str] = []
        compatible = True

        if left.currency != right.currency:
            reasons.append(
                f"Currency mismatch: {left.currency} versus {right.currency}."
            )
            compatible = False
        if left.kind != right.kind:
            reasons.append(f"Direction mismatch: {left.kind} versus {right.kind}.")
            compatible = False
        if left.party_id != right.party_id:
            reasons.append(
                "Party mismatch; entries for different parties are not grouped."
            )
            compatible = False
        if left.status == "cancelled" or right.status == "cancelled":
            reasons.append("Cancelled entries are excluded from duplicate detection.")
            compatible = False

        breakdown = {
            "amount": _amount_score(amount_difference, Decimal(left.amount)),
            "date": _date_score(date_difference),
            "label": _label_score(left.description, right.description, 25),
            "party": 5 if left.party_id == right.party_id else 0,
            "direction": 5 if left.kind == right.kind else 0,
        }
        reasons.extend(_amount_reason(amount_difference, "first entry", "second entry"))
        reasons.extend(_date_reason(date_difference))
        reasons.extend(_label_reason(left.description, right.description))
        if left.party_id == right.party_id:
            reasons.append(
                "Party matches."
                if left.party_id is not None
                else "Both entries have no party."
            )
        if left.kind == right.kind:
            reasons.append(f"Direction matches ({left.kind}).")

        if amount_difference > _DUPLICATE_AMOUNT_TOLERANCE:
            reasons.append("Amount difference exceeds the duplicate tolerance of 0.01.")
            compatible = False
        if date_difference > 1:
            reasons.append("Date difference exceeds the one-day duplicate window.")
            compatible = False
        score = sum(breakdown.values())
        return score, breakdown, reasons, compatible and score >= threshold


def _canonical_amount(value: str) -> str:
    amount = Decimal(value)
    return format(amount, "f")


def _amount_score(difference: Decimal, baseline: Decimal) -> int:
    if difference == 0:
        return 40
    if difference <= _DUPLICATE_AMOUNT_TOLERANCE:
        return 32
    tolerance = max(abs(baseline) * Decimal("0.01"), _DUPLICATE_AMOUNT_TOLERANCE)
    if difference >= tolerance:
        return 0
    scaled = Decimal(24) * (1 - difference / tolerance)
    return max(0, int(scaled.to_integral_value(rounding=ROUND_HALF_UP)))


def _date_score(days: int) -> int:
    if days == 0:
        return 25
    if days == 1:
        return 20
    if days <= 3:
        return 10
    if days <= 7:
        return 3
    return 0


def _tokens(value: str) -> set[str]:
    normalized = unicodedata.normalize("NFKD", value).casefold()
    unaccented = "".join(char for char in normalized if not unicodedata.combining(char))
    return set(_TOKEN_PATTERN.findall(unaccented))


def _label_score(left: str, right: str, maximum: int) -> int:
    left_tokens, right_tokens = _tokens(left), _tokens(right)
    if not left_tokens or not right_tokens:
        return 0
    similarity = Decimal(maximum * 2 * len(left_tokens & right_tokens)) / Decimal(
        len(left_tokens) + len(right_tokens)
    )
    return int(similarity.to_integral_value(rounding=ROUND_HALF_UP))


def _amount_reason(difference: Decimal, left_name: str, right_name: str) -> list[str]:
    if difference == 0:
        return ["Amounts match exactly."]
    if difference <= _DUPLICATE_AMOUNT_TOLERANCE:
        return ["Amounts differ by no more than 0.01."]
    return [
        (
            f"Amounts differ by {format(difference, 'f')} between "
            f"the {left_name} and {right_name}."
        )
    ]


def _date_reason(days: int) -> list[str]:
    if days == 0:
        return ["Dates match exactly."]
    if days == 1:
        return ["Dates are one day apart."]
    return [f"Dates are {days} days apart."]


def _label_reason(left: str, right: str) -> list[str]:
    similarity = _label_score(left, right, 100)
    if similarity == 100:
        return ["Labels match after case, accent, and punctuation normalization."]
    if similarity:
        return [f"Labels share {similarity}% token similarity."]
    return ["Labels have no normalized tokens in common."]


def _duplicate_entry_ref(entry: DuplicateEntryIn) -> DuplicateEntryRefOut:
    return DuplicateEntryRefOut(
        id=entry.id,
        entryNumber=entry.entry_number,
        entryDate=entry.entry_date,
        status=entry.status,
        description=entry.description,
    )
