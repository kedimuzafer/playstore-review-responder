import path from 'path';
import { ensureDir, loadReplyState, saveReplyState, appendRunReport } from './lib/store.js';

function reviewKey(packageName, reviewId) {
  return `${packageName}:${reviewId}`;
}

function pickListingForLanguage(listings) {
  if (!Array.isArray(listings) || listings.length === 0) return null;
  return listings[0];
}

export async function runResponder({ config, playClient, openaiClient, reason = 'manual_once' }) {
  await ensureDir(config.dataDir);
  await ensureDir(path.join(config.dataDir, 'reports'));

  const replyState = await loadReplyState(config.dataDir);
  const report = {
    runAt: new Date().toISOString(),
    reason,
    dryRun: config.dryRun,
    apps: [],
    totals: {
      fetched: 0,
      attempted: 0,
      replied: 0,
      skippedAlreadyHandled: 0,
      failed: 0,
    },
  };

  for (const app of config.appsConfig.apps) {
    const appReport = {
      packageName: app.packageName,
      name: app.name || '',
      fetched: 0,
      attempted: 0,
      replied: 0,
      skippedAlreadyHandled: 0,
      failed: 0,
      items: [],
    };

    const reviews = await playClient.getUnrepliedReviews({
      packageName: app.packageName,
      maxResults: config.maxReviewsPerPage,
      maxPages: app.maxPagesPerRun || config.maxPagesPerRun,
    });

    appReport.fetched = reviews.length;

    for (const review of reviews) {
      const key = reviewKey(app.packageName, review.reviewId);
      if (replyState.replied[key]) {
        appReport.skippedAlreadyHandled += 1;
        appReport.items.push({ reviewId: review.reviewId, action: 'skipped_already_handled' });
        continue;
      }

      appReport.attempted += 1;
      const listingContext = pickListingForLanguage(app.listings || []);
      const supportEmail = app.supportEmail || config.supportEmail;

      try {
        const replyText = await openaiClient.createReply({
          review,
          appContext: app,
          listingContext,
          supportEmail,
          replyCharLimit: config.replyCharLimit,
        });

        if (!config.dryRun) {
          await playClient.replyToReview({
            packageName: app.packageName,
            reviewId: review.reviewId,
            replyText,
          });
        }

        replyState.replied[key] = {
          packageName: app.packageName,
          reviewId: review.reviewId,
          repliedAt: new Date().toISOString(),
          dryRun: config.dryRun,
          reviewText: review.text,
          replyText,
          starRating: review.starRating,
        };

        appReport.replied += 1;
        appReport.items.push({
          reviewId: review.reviewId,
          action: config.dryRun ? 'dry_run_generated' : 'replied',
          starRating: review.starRating,
        });
      } catch (error) {
        appReport.failed += 1;
        appReport.items.push({
          reviewId: review.reviewId,
          action: 'failed',
          error: error.message,
        });
      }
    }

    report.apps.push(appReport);
  }

  for (const appReport of report.apps) {
    report.totals.fetched += appReport.fetched;
    report.totals.attempted += appReport.attempted;
    report.totals.replied += appReport.replied;
    report.totals.skippedAlreadyHandled += appReport.skippedAlreadyHandled;
    report.totals.failed += appReport.failed;
  }

  await saveReplyState(config.dataDir, replyState);
  await appendRunReport(config.dataDir, report);
  return report;
}

export async function previewUnreplied({ config, playClient }) {
  const rows = [];
  for (const app of config.appsConfig.apps) {
    const reviews = await playClient.getUnrepliedReviews({
      packageName: app.packageName,
      maxResults: Math.min(config.maxReviewsPerPage, 20),
      maxPages: 1,
    });
    for (const review of reviews) {
      rows.push({
        packageName: app.packageName,
        reviewId: review.reviewId,
        stars: review.starRating,
        text: review.text,
      });
    }
  }
  return rows;
}
