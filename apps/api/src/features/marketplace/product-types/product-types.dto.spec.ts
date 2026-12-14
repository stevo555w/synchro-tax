/**
 * Rôle : Vérifie les contrats runtime d'écriture du référentiel global
 * des types de produits.
 *
 * Couverture :
 *   - valeurs par défaut de création et normalisation d'icône ;
 *   - validation des bornes de code, libellé et ordre de tri ;
 *   - PATCH strict, sans possibilité de modifier la clé primaire.
 *
 * Dépend de : `product-types.dto.ts` et Vitest.
 * Ressources DB touchées : aucune.
 */

import { describe, expect, it } from 'vitest';

import {
  CreateProductTypeSchema,
  UpdateProductTypeSchema,
} from './product-types.dto';

describe('ProductTypes write DTO schemas', () => {
  describe('CreateProductTypeSchema', () => {
    it('applies defaults and normalizes a blank icon name', () => {
      expect(
        CreateProductTypeSchema.parse({
          code: 'coffee_beans',
          label: 'Grains de café',
          scope: 'food',
          iconName: '',
        }),
      ).toEqual({
        code: 'coffee_beans',
        label: 'Grains de café',
        scope: 'food',
        iconName: null,
        sortOrder: 0,
        isActive: true,
      });
    });

    it('rejects codes outside the DB-aligned format and length', () => {
      expect(
        CreateProductTypeSchema.safeParse({
          code: 'Coffee-Beans',
          label: 'Grains de café',
          scope: 'food',
        }).success,
      ).toBe(false);
      expect(
        CreateProductTypeSchema.safeParse({
          code: `a${'b'.repeat(40)}`,
          label: 'Grains de café',
          scope: 'food',
        }).success,
      ).toBe(false);
    });

    it('rejects invalid scope and sort-order boundaries', () => {
      expect(
        CreateProductTypeSchema.safeParse({
          code: 'coffee_beans',
          label: 'Grains de café',
          scope: 'groceries',
        }).success,
      ).toBe(false);
      expect(
        CreateProductTypeSchema.safeParse({
          code: 'coffee_beans',
          label: 'Grains de café',
          scope: 'food',
          sortOrder: 32768,
        }).success,
      ).toBe(false);
    });
  });

  describe('UpdateProductTypeSchema', () => {
    it('allows an explicit null icon and omitted fields', () => {
      expect(UpdateProductTypeSchema.parse({ iconName: null })).toEqual({
        iconName: null,
      });
    });

    it('rejects code changes and unknown fields', () => {
      expect(
        UpdateProductTypeSchema.safeParse({ code: 'new_code' }).success,
      ).toBe(false);
      expect(
        UpdateProductTypeSchema.safeParse({ unknownField: true }).success,
      ).toBe(false);
    });
  });
});
