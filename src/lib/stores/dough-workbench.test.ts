import { describe, expect, test } from 'vitest';
import { DoughWorkbench } from '$lib/stores/dough-workbench.svelte';
import type { DoughPlannerState } from '$lib/utils/dough-planner';

function sourdoughBench() {
	const bench = new DoughWorkbench();
	bench.leavening = 'sourdough';
	bench.sizingMode = 'flour';
	bench.flourWeight = 1000;
	bench.starterPercentage = 20;
	bench.starterHydrationPercentage = 100;
	bench.hydrationPercentage = 70;
	bench.targetHydrationPercentage = 70;
	return bench;
}

describe('DoughWorkbench target hydration', () => {
	test('has no delta or overall hydration for yeast', () => {
		const bench = new DoughWorkbench();
		bench.leavening = 'yeast';
		bench.targetHydrationPercentage = 80;
		expect(bench.hydrationDelta).toBeNull();
		expect(bench.overallHydration).toBeNull();
	});

	test('reports the overall hydration of a sourdough, starter flour included', () => {
		expect(sourdoughBench().overallHydration).toBe(63.6);
	});

	test('reports the water needed to reach the target overall hydration', () => {
		expect(sourdoughBench().hydrationDelta).toBe(70);
	});

	test('reports a negative delta when the dough is wetter than the target', () => {
		const bench = sourdoughBench();
		bench.targetHydrationPercentage = 60;
		expect(bench.hydrationDelta).toBeLessThan(0);
	});

	test('a freshly loaded sourdough plan reads on target', () => {
		const bench = new DoughWorkbench();
		const state: DoughPlannerState = {
			flourWeight: 1000,
			hydrationPercentage: 70,
			saltPercentage: 2,
			oilPercentage: 0,
			sugarPercentage: 0,
			yeastType: 'instant',
			roomHours: 4,
			fridgeHours: 0,
			leavening: 'sourdough',
			starterPercentage: 20,
			starterHydrationPercentage: 100,
			sizing: { mode: 'flour', flourWeight: 1000, doughWeight: 0, ballCount: 6, ballWeight: 260 }
		};
		bench.load(state, 'Surdej');
		expect(bench.targetHydrationPercentage).toBe(63.6);
		expect(bench.hydrationDelta).toBeCloseTo(0, 0);
		expect(Math.abs(bench.hydrationDelta ?? 99)).toBeLessThan(0.5);
	});
});
