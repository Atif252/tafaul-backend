import { Sequelize } from 'sequelize';
import userSchema from '../models/schemas/user.model';
import userSessionSchema from '../models/schemas/user-session.model';
import projectSchema from '../models/schemas/project.model';
import blockSchema from '../models/schemas/block.model';
import plotSchema from '../models/schemas/plot.model';
import leadSchema from '../models/schemas/lead.model';
import leadNoteSchema from '../models/schemas/lead-note.model';
import saleSchema from '../models/schemas/sale.model';
import salePlotSchema from '../models/schemas/sale-plot.model';
import activityLogSchema from '../models/schemas/activity-log.model';

export interface Models {
  userModel: ReturnType<typeof userSchema>;
  userSessionModel: ReturnType<typeof userSessionSchema>;
  projectModel: ReturnType<typeof projectSchema>;
  blockModel: ReturnType<typeof blockSchema>;
  plotModel: ReturnType<typeof plotSchema>;
  leadModel: ReturnType<typeof leadSchema>;
  leadNoteModel: ReturnType<typeof leadNoteSchema>;
  saleModel: ReturnType<typeof saleSchema>;
  salePlotModel: ReturnType<typeof salePlotSchema>;
  activityLogModel: ReturnType<typeof activityLogSchema>;
}

/**
 * Registers every model and association on a Sequelize instance. Lives here
 * rather than inside DatabaseService (as in hhc-backend) because the seeder
 * and create-admin scripts need the same models outside Nest.
 *
 * Associations never create constraints: the schema, foreign keys included,
 * comes from the migrations only. sync() is never called.
 */
export function initModels(sequelize: Sequelize): Models {
  const userModel = userSchema(sequelize);
  const userSessionModel = userSessionSchema(sequelize);
  const projectModel = projectSchema(sequelize);
  const blockModel = blockSchema(sequelize);
  const plotModel = plotSchema(sequelize);
  const leadModel = leadSchema(sequelize);
  const leadNoteModel = leadNoteSchema(sequelize);
  const saleModel = saleSchema(sequelize);
  const salePlotModel = salePlotSchema(sequelize);
  const activityLogModel = activityLogSchema(sequelize);

  const noFk = { constraints: false };

  userSessionModel.belongsTo(userModel, {
    foreignKey: 'userId',
    as: 'user',
    ...noFk,
  });

  // Inventory
  projectModel.hasMany(blockModel, {
    foreignKey: 'projectId',
    as: 'blocks',
    ...noFk,
  });
  blockModel.belongsTo(projectModel, {
    foreignKey: 'projectId',
    as: 'project',
    ...noFk,
  });
  projectModel.hasMany(plotModel, {
    foreignKey: 'projectId',
    as: 'plots',
    ...noFk,
  });
  plotModel.belongsTo(projectModel, {
    foreignKey: 'projectId',
    as: 'project',
    ...noFk,
  });
  blockModel.hasMany(plotModel, {
    foreignKey: 'blockId',
    as: 'plots',
    ...noFk,
  });
  plotModel.belongsTo(blockModel, {
    foreignKey: 'blockId',
    as: 'block',
    ...noFk,
  });

  // Leads
  leadModel.belongsTo(projectModel, {
    foreignKey: 'projectId',
    as: 'project',
    ...noFk,
  });
  leadModel.belongsTo(userModel, {
    foreignKey: 'assignedToId',
    as: 'assignedTo',
    ...noFk,
  });
  leadModel.hasMany(leadNoteModel, {
    foreignKey: 'leadId',
    as: 'notes',
    ...noFk,
  });
  leadNoteModel.belongsTo(leadModel, {
    foreignKey: 'leadId',
    as: 'lead',
    ...noFk,
  });
  leadNoteModel.belongsTo(userModel, {
    foreignKey: 'authorId',
    as: 'author',
    ...noFk,
  });

  // Sales
  saleModel.belongsTo(projectModel, {
    foreignKey: 'projectId',
    as: 'project',
    ...noFk,
  });
  saleModel.belongsTo(leadModel, {
    foreignKey: 'leadId',
    as: 'lead',
    ...noFk,
  });
  saleModel.belongsTo(userModel, {
    foreignKey: 'salespersonId',
    as: 'salesperson',
    ...noFk,
  });
  saleModel.belongsTo(userModel, {
    foreignKey: 'createdById',
    as: 'createdBy',
    ...noFk,
  });
  saleModel.hasMany(salePlotModel, {
    foreignKey: 'saleId',
    as: 'salePlots',
    ...noFk,
  });
  salePlotModel.belongsTo(saleModel, {
    foreignKey: 'saleId',
    as: 'sale',
    ...noFk,
  });
  salePlotModel.belongsTo(plotModel, {
    foreignKey: 'plotId',
    as: 'plot',
    ...noFk,
  });
  plotModel.hasMany(salePlotModel, {
    foreignKey: 'plotId',
    as: 'salePlots',
    ...noFk,
  });

  activityLogModel.belongsTo(userModel, {
    foreignKey: 'actorId',
    as: 'actor',
    ...noFk,
  });

  return {
    userModel,
    userSessionModel,
    projectModel,
    blockModel,
    plotModel,
    leadModel,
    leadNoteModel,
    saleModel,
    salePlotModel,
    activityLogModel,
  };
}
