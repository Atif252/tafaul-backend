import { ConfigurationService } from 'src/configuration/configuration.service';
import { ActivityLogRepository } from 'src/modules/activity-log/activity-log.repository';
import { ActivityLogService } from 'src/modules/activity-log/activity-log.service';
import { LeadsRepository } from 'src/modules/leads/leads.repository';
import { LeadsService } from 'src/modules/leads/leads.service';
import { PlotsRepository } from 'src/modules/plots/plots.repository';
import { PlotsService } from 'src/modules/plots/plots.service';
import { ProjectsRepository } from 'src/modules/projects/projects.repository';
import { ProjectsService } from 'src/modules/projects/projects.service';
import { PublicService } from 'src/modules/public/public.service';
import { RevalidateService } from 'src/modules/revalidate/revalidate.service';
import { SalesRepository } from 'src/modules/sales/sales.repository';
import { SalesService } from 'src/modules/sales/sales.service';
import { TestDatabase } from './test-database';

/**
 * The domain services wired by hand on a test database, with the site's
 * revalidate webhook replaced by a spy. Same constructors Nest calls.
 */
export function buildServices(tdb: TestDatabase) {
  const config = new ConfigurationService();
  const activity = new ActivityLogService(new ActivityLogRepository(tdb.db));
  const projectsChanged = jest.fn(() => Promise.resolve());
  const revalidate = { projectsChanged } as unknown as RevalidateService;
  const projectsRepo = new ProjectsRepository(tdb.db);
  const projects = new ProjectsService(projectsRepo);
  const plotsRepo = new PlotsRepository(tdb.db);
  const plots = new PlotsService(
    plotsRepo,
    projects,
    projectsRepo,
    tdb.db,
    activity,
    revalidate,
  );
  const leadsRepo = new LeadsRepository(tdb.db);
  const leads = new LeadsService(leadsRepo, projects, tdb.db, config, activity);
  const sales = new SalesService(
    new SalesRepository(tdb.db),
    plotsRepo,
    leadsRepo,
    leads,
    projects,
    projectsRepo,
    tdb.db,
    activity,
    revalidate,
  );
  const publicService = new PublicService(projects, tdb.db);
  return {
    activity,
    projectsChanged,
    projects,
    plots,
    leads,
    sales,
    publicService,
  };
}
