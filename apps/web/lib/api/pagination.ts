/** Réponse paginée par curseur, utilisée par les listes keyset de l'API. */
export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export type ApiPage<T> = CursorPage<T>;
