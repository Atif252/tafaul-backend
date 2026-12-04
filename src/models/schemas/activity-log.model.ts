import { DataTypes, Model, Sequelize } from 'sequelize';

class ActivityLog extends Model {
  declare id: number;
  declare actorId: number | null;
  declare actorRole: string;
  declare actorName: string | null;
  declare action: string;
  declare entityType: string;
  declare entityId: number;
  declare projectId: number | null;
  declare description: string;
  declare changes: Record<string, { from: any; to: any }> | null;
  declare metadata: Record<string, any> | null;
  declare createdAt: Date;
}

const schema = (sequelize: Sequelize) => {
  return ActivityLog.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      actorId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        comment: 'User ID who performed the action. NULL for SYSTEM actions.',
      },
      actorRole: {
        type: DataTypes.STRING(20),
        allowNull: false,
        comment: 'admin | sales | SYSTEM',
      },
      actorName: {
        type: DataTypes.STRING(120),
        allowNull: true,
        comment: 'Denormalized actor display name for fast reads',
      },
      action: {
        type: DataTypes.STRING(50),
        allowNull: false,
        comment: 'Business action from ActivityAction enum',
      },
      entityType: {
        type: DataTypes.STRING(30),
        allowNull: false,
        comment: 'Entity type from ActivityEntityType enum',
      },
      entityId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        comment: 'Primary key of the affected entity',
      },
      projectId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        comment:
          'Dedicated indexed column for project-scoped queries (metadata.projectSlug carries the slug)',
      },
      description: {
        type: DataTypes.STRING(500),
        allowNull: false,
        comment: 'Human-readable description for admin UI',
      },
      changes: {
        type: DataTypes.JSON,
        allowNull: true,
        comment: 'Field-level diff: { fieldName: { from, to } }',
      },
      metadata: {
        type: DataTypes.JSON,
        allowNull: true,
        comment: 'Additional context',
      },
    },
    {
      timestamps: true,
      updatedAt: false,
      sequelize,
      modelName: 'ActivityLog',
      tableName: 'activity_logs',
      indexes: [
        {
          fields: ['projectId', 'createdAt'],
          name: 'idx_activity_logs_project_created',
        },
        {
          fields: ['entityType', 'entityId'],
          name: 'idx_activity_logs_entity',
        },
        {
          fields: ['actorId', 'createdAt'],
          name: 'idx_activity_logs_actor_created',
        },
        {
          fields: ['action', 'createdAt'],
          name: 'idx_activity_logs_action_created',
        },
      ],
    },
  );
};

export default schema;
export { ActivityLog };
