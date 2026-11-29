import { describe, expect, test } from 'vitest';
import { convertYeastPercentage, getRecipeYeastType, yeastEquivalents } from '$lib/utils/yeast';
import type { Recipe } from '$lib/models';
import type { YeastInfo } from '$lib/models/reference.types';

function buildRecipe(
	yeastName: string,
	overrides?: Partial<Recipe>,
	yeastPercentage = 0.8,
	yeastType: YeastInfo['type'] = 'fresh'
): Recipe {
	return {
		id: 'recipe',
		name: 'Recipe',
		nameDa: 'Opskrift',
		category: 'direct',
		baseWeight: 250,
		hydration: 65,
		mixingSteps: [
			{
				id: 'main',
				name: 'Main dough',
				nameDa: 'Hoveddej',
				ingredients: [
					{
						id: 'flour',
						percentage: 100,
						type: 'flour',
						flourType: 'tipo-00'
					},
					{ id: 'water', name: 'Water', nameDa: 'Vand', percentage: 65, type: 'water' },
					{
						id: 'yeast',
						name: yeastName,
						nameDa: yeastName,
						percentage: yeastPercentage,
						type: 'yeast',
						yeastType
					}
				]
			}
		],
		timeline: [],
		...overrides
	};
}

describe('convertYeastPercentage', () => {
	test('converts fresh yeast to active dry using reference factors', () => {
		expect(convertYeastPercentage(1, 'fresh', 'active-dry')).toBeCloseTo(0.4, 3);
	});

	test('converts active dry to fresh', () => {
		expect(convertYeastPercentage(0.4, 'active-dry', 'fresh')).toBeCloseTo(1, 3);
		expect(convertYeastPercentage(1, 'active-dry', 'fresh')).toBeCloseTo(2.5, 3);
	});

	test('returns the same value when no conversion is needed', () => {
		expect(convertYeastPercentage(0, 'fresh', 'fresh')).toBe(0);
		expect(convertYeastPercentage(0.8, 'fresh', 'fresh')).toBe(0.8);
	});
});

describe('yeastEquivalents', () => {
	test('lists fresh first, then the other types in reference order, excluding the source', () => {
		const result = yeastEquivalents(0.83, 'instant');
		expect(result.map((entry) => entry.type)).toEqual(['fresh', 'active-dry']);
	});

	test('converts instant weight using the reference factors, rounded to 2 decimals', () => {
		const [fresh, activeDry] = yeastEquivalents(0.83, 'instant');
		// 0.83 * 1 / 0.33 = 2.515
		expect(fresh.weight).toBe(2.52);
		// 0.83 * 0.4 / 0.33 = 1.006
		expect(activeDry.weight).toBe(1.01);
	});

	test('from fresh yeast has no fresh entry and keeps reference order', () => {
		const result = yeastEquivalents(1, 'fresh');
		expect(result.map((entry) => entry.type)).toEqual(['active-dry', 'instant']);
		expect(result[0].weight).toBeCloseTo(0.4, 2);
		expect(result[1].weight).toBeCloseTo(0.33, 2);
	});

	test('from active dry yeast puts fresh first', () => {
		const result = yeastEquivalents(2, 'active-dry');
		expect(result.map((entry) => entry.type)).toEqual(['fresh', 'instant']);
		expect(result[0].weight).toBeCloseTo(5, 2);
		expect(result[1].weight).toBeCloseTo(1.65, 2);
	});

	test('carries the Danish name from the reference data', () => {
		const result = yeastEquivalents(1, 'instant');
		expect(result.find((entry) => entry.type === 'fresh')?.nameDa).toBe('Frisk gær');
		expect(result.find((entry) => entry.type === 'active-dry')?.nameDa).toBe('Aktiv tørgær');
	});

	test('returns an empty list for zero or negative weight', () => {
		expect(yeastEquivalents(0, 'instant')).toEqual([]);
		expect(yeastEquivalents(-1, 'fresh')).toEqual([]);
	});
});

describe('getRecipeYeastType', () => {
	test('prefers explicit yeastType on ingredient over name inference', () => {
		const recipe = buildRecipe('Instant yeast', {}, 0.8, 'active-dry');
		expect(getRecipeYeastType(recipe)).toBe('active-dry');
	});

	test('detects active-dry yeastType from ingredient', () => {
		const recipe = buildRecipe('Dry yeast', {}, 0.8, 'active-dry');
		expect(getRecipeYeastType(recipe)).toBe('active-dry');
	});

	test('detects instant yeastType from ingredient', () => {
		const recipe = buildRecipe('Instant yeast', {}, 0.8, 'instant');
		expect(getRecipeYeastType(recipe)).toBe('instant');
	});

	test('defaults to fresh yeast when yeastType is fresh', () => {
		const recipe = buildRecipe('Yeast', {}, 0.2, 'fresh');
		expect(getRecipeYeastType(recipe)).toBe('fresh');
	});
});
