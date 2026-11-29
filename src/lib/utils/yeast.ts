// ABOUTME: Yeast type detection and conversion between fresh, active-dry, and instant
import type { Recipe } from '$lib/models/recipe.types';
import type { YeastInfo } from '$lib/models/reference.types';
import { yeastInfo } from '$lib/data/reference';
import { getAllIngredients } from './baker-percentage';

const yeastByType = new Map<YeastInfo['type'], YeastInfo>(
	yeastInfo.map((info) => [info.type, info])
);

function getConversionFactor(type: YeastInfo['type']): number {
	return yeastByType.get(type)?.conversionFactor ?? 1;
}

export function convertYeastPercentage(
	percentage: number,
	from: YeastInfo['type'],
	to: YeastInfo['type']
): number {
	if (percentage <= 0 || from === to) return percentage;

	const fromFactor = getConversionFactor(from);
	const toFactor = getConversionFactor(to);

	// Convert relative to fresh yeast baseline
	const converted = percentage * (toFactor / fromFactor);
	return Math.round(converted * 1000) / 1000;
}

export function yeastEquivalents(
	weight: number,
	from: YeastInfo['type']
): { type: YeastInfo['type']; nameDa: string; weight: number }[] {
	if (weight <= 0) return [];

	const fromFactor = getConversionFactor(from);
	const others = yeastInfo
		.filter((info) => info.type !== from)
		.map((info) => ({
			type: info.type,
			nameDa: info.nameDa,
			weight: Math.round(((weight * info.conversionFactor) / fromFactor) * 100) / 100
		}));

	return [...others.filter((o) => o.type === 'fresh'), ...others.filter((o) => o.type !== 'fresh')];
}

export function getRecipeYeastType(recipe: Recipe): YeastInfo['type'] {
	const allIngredients = getAllIngredients(recipe);
	const yeastIngredients = allIngredients.filter((ing) => ing.type === 'yeast');

	// Use explicit yeastType from ingredient
	for (const ing of yeastIngredients) {
		if (ing.type === 'yeast' && ing.yeastType) return ing.yeastType;
	}

	return 'fresh';
}
