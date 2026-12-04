import { Injectable, Logger } from '@nestjs/common';
import { ConfigurationService } from 'src/configuration/configuration.service';

/** How long the site gets to answer before the call is abandoned. */
const TIMEOUT_MS = 5000;

/** The site's cache tag for a project's inventory (its getInventory()). */
export const projectTag = (slug: string) => `project:${slug}`;

/**
 * Tells the public website that a project's prices or statuses changed, so it
 * drops its cached copy of the inventory and the pages show the change within
 * seconds instead of at the next deploy.
 *
 *   POST SITE_REVALIDATE_URL
 *   x-revalidate-secret: REVALIDATE_SECRET
 *   { "tags": ["project:<slug>"] }
 *
 * Fire-and-forget, like ActivityLogService.safeLog(): callers do not await it,
 * and a slow, failing or unconfigured site never fails the change that
 * triggered it. A missed call only means the site shows the old data until
 * its next revalidation, so a failure is logged, not retried.
 */
@Injectable()
export class RevalidateService {
  private readonly logger = new Logger(RevalidateService.name);

  constructor(private readonly configService: ConfigurationService) {}

  /** Never rejects. The promise is returned only so tests can wait for it. */
  async projectsChanged(slugs: Iterable<string>): Promise<void> {
    const tags = [...new Set(slugs)].map(projectTag);
    if (!tags.length) return;
    const { url, secret } = this.configService.siteRevalidate;
    if (!url) return;

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-revalidate-secret': secret,
        },
        body: JSON.stringify({ tags }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        this.logger.warn(
          `Site revalidation for ${tags.join(', ')} answered ${res.status}`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Site revalidation for ${tags.join(', ')} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
