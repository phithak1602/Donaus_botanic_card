import type { RunReviewResult, RunReviewState } from '@bcq/shared';
import type { FixtureRoute } from './index';

const reviewed = new Set<string>();

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/me/runs/:id/review',
    ({ id }): RunReviewState => ({
      can_review: !reviewed.has(id),
      reviewed: reviewed.has(id),
      gp: 20,
      stations: [
        { id: 1, game: 'pitcher' },
        { id: 3, game: 'cottoncatch' },
        { id: 5, game: 'pipes' },
        { id: 8, game: 'rainforest_ar' },
        { id: 9, game: 'pollinator' },
        { id: 10, game: 'butterfly_ar' },
      ],
    }),
  ],
  [
    'POST',
    '/me/runs/:id/review',
    ({ id }): RunReviewResult => {
      reviewed.add(id);
      return { gp_added: 20, balance: 1960 };
    },
  ],
];
