import { Injectable, NotFoundException } from '@nestjs/common';
import { ErrorCode } from 'src/shared/error-codes';
import { Project, ProjectSummary } from './projects.interface';
import { ProjectsRepository } from './projects.repository';

@Injectable()
export class ProjectsService {
  constructor(private readonly projectsRepo: ProjectsRepository) {}

  /** The project for a slug, or 404 PROJECT_NOT_FOUND. */
  async getBySlug(slug: string): Promise<Project> {
    const project = await this.projectsRepo.findBySlug(slug);
    if (!project) {
      throw new NotFoundException({
        code: ErrorCode.ProjectNotFound,
        message: `No project with the slug "${slug}"`,
        details: { slug },
      });
    }
    return project;
  }

  async findBySlug(slug: string): Promise<Project | null> {
    return this.projectsRepo.findBySlug(slug);
  }

  async summaries(): Promise<ProjectSummary[]> {
    return this.projectsRepo.summaries(await this.projectsRepo.findAll());
  }
}
