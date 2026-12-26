// Lighthouse CI: scores the pages a visitor opens first, on a throttled mid-range phone (the
// mobile preset), on every PR. Reports go to a CI artifact, never to a public upload.
// The live match and tournament links have no data in CI: they still load the page's code,
// which is what the speed scores measure. Real phones are measured in production (web-vitals).
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'pnpm --filter @cricoraa/web preview --host 127.0.0.1 --port 4173',
      startServerReadyPattern: '4173',
      url: [
        'http://127.0.0.1:4173/',
        'http://127.0.0.1:4173/sign-in',
        'http://127.0.0.1:4173/m/00000000-0000-4000-8000-000000000000',
        'http://127.0.0.1:4173/t/lighthouse',
      ],
      numberOfRuns: 3,
      settings: { onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'] },
    },
    assert: {
      // Speed scores jump on shared CI machines (one run of three can drop 25 points), so the
      // median of the three runs is checked, not the run Lighthouse calls typical.
      assertMatrix: [
        {
          matchingUrlPattern: '.*',
          assertions: {
            'categories:performance': ['error', { minScore: 0.8, aggregationMethod: 'median' }],
            'categories:accessibility': ['error', { minScore: 0.9 }],
            'categories:best-practices': ['error', { minScore: 0.9 }],
            'categories:seo': ['warn', { minScore: 0.9 }],
            // The test server is plain http, and robots.txt comes from a Pages Function in
            // production: neither says anything about the real site.
            'is-on-https': 'off',
            'redirects-http': 'off',
            'robots-txt': 'off',
          },
        },
      ],
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci' },
  },
};
