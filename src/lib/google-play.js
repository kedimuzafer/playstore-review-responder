import { google } from 'googleapis';
import { GoogleAuth } from 'google-auth-library';

function latestUserComment(comments = []) {
  for (let i = comments.length - 1; i >= 0; i -= 1) {
    if (comments[i]?.userComment) return comments[i].userComment;
  }
  return null;
}

function hasDeveloperReply(comments = []) {
  return comments.some((comment) => Boolean(comment?.developerComment));
}

function normalizeReview(review) {
  const comments = review?.comments || [];
  const userComment = latestUserComment(comments);
  return {
    reviewId: review?.reviewId,
    authorName: review?.authorName || 'User',
    text: userComment?.text?.trim() || '',
    reviewerLanguage: userComment?.reviewerLanguage || '',
    starRating: Number(userComment?.starRating || 0),
    hasDeveloperReply: hasDeveloperReply(comments),
    hasTextComment: Boolean(userComment?.text),
  };
}

export class GooglePlayClient {
  constructor({ keyFile }) {
    this.keyFile = keyFile;
    this.androidpublisher = null;
  }

  async init() {
    const auth = new GoogleAuth({
      keyFile: this.keyFile,
      scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });
    const authClient = await auth.getClient();
    this.androidpublisher = google.androidpublisher({
      version: 'v3',
      auth: authClient,
    });
  }

  async getUnrepliedReviews({ packageName, maxResults = 100, maxPages = 20 }) {
    const reviews = [];
    const seenReviewIds = new Set();
    let pageToken;
    let pages = 0;

    while (pages < maxPages) {
      const response = await this.androidpublisher.reviews.list({
        packageName,
        maxResults,
        token: pageToken,
      });

      const batch = response?.data?.reviews || [];
      for (const review of batch) {
        if (!review?.reviewId || seenReviewIds.has(review.reviewId)) continue;
        seenReviewIds.add(review.reviewId);

        if (hasDeveloperReply(review.comments || [])) continue;
        const normalizedReview = normalizeReview(review);
        if (!normalizedReview.hasTextComment) continue;
        reviews.push(normalizedReview);
      }

      const nextPageToken = response?.data?.tokenPagination?.nextPageToken || undefined;
      if (!nextPageToken) break;
      pageToken = nextPageToken;
      pages += 1;
    }

    return reviews;
  }

  async replyToReview({ packageName, reviewId, replyText }) {
    await this.androidpublisher.reviews.reply({
      packageName,
      reviewId,
      requestBody: { replyText },
    });
  }

  async testAccess(packageName) {
    await this.androidpublisher.reviews.list({ packageName, maxResults: 1 });
  }

  async listAccessibleApps() {
    const response = await this.androidpublisher.applications.list({
      maxResults: 200,
    });

    return (response?.data?.applications || [])
      .map((item) => ({
        packageName: item.packageName,
        name: item.name || item.packageName,
      }))
      .filter((item) => Boolean(item.packageName));
  }
}
