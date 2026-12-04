import { DataTypes, ModelAttributes, QueryInterface } from 'sequelize';

/**
 * The whole first schema: staff and their sessions, projects, blocks, plots,
 * leads and their notes, sales and their plots, and the activity log.
 *
 * Written with queryInterface and DataTypes only, so it runs unchanged on
 * SQLite (development), MySQL and PostgreSQL (go-live). Enumerations are
 * DataTypes.ENUM: a native ENUM on MySQL, a CREATE TYPE on PostgreSQL, TEXT on
 * SQLite. Money is BIGINT halalas; areas and lengths are DECIMAL.
 *
 * Safe to re-run: each table and index is checked before it is created, and
 * down() drops only what exists.
 */

const id = {
  type: DataTypes.INTEGER,
  autoIncrement: true,
  primaryKey: true,
  allowNull: false,
};
const timestamps = {
  createdAt: { type: DataTypes.DATE, allowNull: false },
  updatedAt: { type: DataTypes.DATE, allowNull: false },
};
const softDelete = {
  deletedAt: {
    type: DataTypes.DATE,
    allowNull: true,
    comment: 'Soft delete (paranoid)',
  },
};
const ref = (
  table: string,
  onDelete: 'CASCADE' | 'RESTRICT' | 'SET NULL',
  allowNull = false,
) => ({
  type: DataTypes.INTEGER,
  allowNull,
  references: { model: table, key: 'id' },
  onUpdate: 'CASCADE',
  onDelete,
});

interface TableSpec {
  name: string;
  columns: ModelAttributes;
  indexes: { name: string; fields: string[]; unique?: boolean }[];
}

/** In creation order: every table only references tables above it. */
const TABLES: TableSpec[] = [
  {
    name: 'users',
    columns: {
      id,
      name: {
        type: DataTypes.STRING(120),
        allowNull: false,
        comment: 'Display name, shown on leads, sales and the activity log',
      },
      email: {
        type: DataTypes.STRING(255),
        allowNull: false,
        comment: 'Login. Stored lower-case',
      },
      phone: { type: DataTypes.STRING(20), allowNull: true },
      role: {
        type: DataTypes.ENUM('admin', 'sales'),
        allowNull: false,
        comment: 'admin | sales',
      },
      password: {
        type: DataTypes.STRING(255),
        allowNull: false,
        comment: 'bcrypt hash',
      },
      isActive: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        comment: 'false = deactivated: cannot sign in, sessions revoked',
      },
      mustChangePassword: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        comment:
          'Set while the account still has a temporary password from an Admin',
      },
      lastLoggedInAt: { type: DataTypes.DATE, allowNull: true },
      ...timestamps,
      ...softDelete,
    },
    indexes: [
      { name: 'users_email_unique', fields: ['email'], unique: true },
      { name: 'idx_users_role', fields: ['role'] },
    ],
  },
  {
    name: 'user_sessions',
    columns: {
      id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
      userId: ref('users', 'CASCADE'),
      deviceLabel: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: 'User-Agent at sign-in, to tell sessions apart',
      },
      lastSeenAt: { type: DataTypes.DATE, allowNull: false },
      revokedAt: { type: DataTypes.DATE, allowNull: true },
      refreshJti: {
        type: DataTypes.STRING(36),
        allowNull: true,
        comment: 'jti of the latest refresh token issued (rotation)',
      },
      previousRefreshJti: {
        type: DataTypes.STRING(36),
        allowNull: true,
        comment: 'jti of the one before it (grace window for racing refreshes)',
      },
      refreshRotatedAt: { type: DataTypes.DATE, allowNull: true },
      refreshExpiresAt: { type: DataTypes.DATE, allowNull: true },
      ...timestamps,
    },
    indexes: [
      { name: 'idx_user_sessions_user', fields: ['userId', 'revokedAt'] },
      {
        name: 'idx_user_sessions_refresh_expires_at',
        fields: ['refreshExpiresAt'],
      },
    ],
  },
  {
    name: 'projects',
    columns: {
      id,
      slug: {
        type: DataTypes.STRING(60),
        allowNull: false,
        comment: "The site's URL segment and cache tag (project:<slug>)",
      },
      name: { type: DataTypes.STRING(120), allowNull: false },
      priced: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment:
          'true = the site shows prices, so every available plot must have one',
      },
      ...timestamps,
    },
    indexes: [{ name: 'projects_slug_unique', fields: ['slug'], unique: true }],
  },
  {
    name: 'blocks',
    columns: {
      id,
      projectId: ref('projects', 'RESTRICT'),
      no: {
        type: DataTypes.INTEGER,
        allowNull: false,
        comment: 'Block number on the plan',
      },
      wholeSale: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: 'Sold only as a whole: its plots are never sold one by one',
      },
      price: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'Whole-block value in halalas (wholeSale blocks)',
      },
      area: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: true,
        comment: 'Square metres, where the plan states it',
      },
      ...timestamps,
    },
    indexes: [
      {
        name: 'blocks_project_no_unique',
        fields: ['projectId', 'no'],
        unique: true,
      },
    ],
  },
  {
    name: 'plots',
    columns: {
      id,
      projectId: ref('projects', 'RESTRICT'),
      blockId: ref('blocks', 'RESTRICT'),
      no: {
        type: DataTypes.INTEGER,
        allowNull: false,
        comment: 'Plot number on the plan, unique within the project',
      },
      use: {
        type: DataTypes.ENUM('residential', 'mixed'),
        allowNull: false,
        comment: 'residential | mixed',
      },
      sale: {
        type: DataTypes.ENUM('individual', 'developer', 'block'),
        allowNull: false,
        defaultValue: 'individual',
        comment: 'individual | developer | block (only with its whole block)',
      },
      status: {
        type: DataTypes.ENUM('available', 'reserved', 'sold'),
        allowNull: false,
        defaultValue: 'available',
        comment: 'available | reserved | sold',
      },
      area: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        comment: 'Square metres',
      },
      price: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'Base price in halalas (before RETT and brokerage)',
      },
      frontage: {
        type: DataTypes.DECIMAL(8, 2),
        allowNull: true,
        comment: 'Metres of street frontage (developer plots)',
      },
      sides: {
        type: DataTypes.JSON,
        allowNull: true,
        comment: 'Side lengths in metres { north, south, east, west }',
      },
      ...timestamps,
    },
    indexes: [
      {
        name: 'plots_project_no_unique',
        fields: ['projectId', 'no'],
        unique: true,
      },
      { name: 'idx_plots_project_status', fields: ['projectId', 'status'] },
      { name: 'idx_plots_block', fields: ['blockId'] },
    ],
  },
  {
    name: 'leads',
    columns: {
      id,
      projectId: {
        ...ref('projects', 'SET NULL', true),
        comment: 'The project the lead asked about; null when not given',
      },
      plotText: {
        type: DataTypes.STRING(60),
        allowNull: true,
        comment: 'The plot or block they named, free text as typed',
      },
      name: { type: DataTypes.STRING(80), allowNull: false },
      mobile: {
        type: DataTypes.STRING(10),
        allowNull: false,
        comment: 'Saudi mobile, normalised to 05XXXXXXXX',
      },
      broker: {
        type: DataTypes.STRING(20),
        allowNull: true,
        comment: 'Broker (FAL) licence number, when a broker sent them',
      },
      consentText: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment:
          'The exact consent wording the person agreed to (form leads only)',
      },
      source: {
        type: DataTypes.ENUM('form', 'manual'),
        allowNull: false,
        comment: 'form | manual',
      },
      status: {
        type: DataTypes.ENUM('new', 'contacted', 'reserved', 'won', 'lost'),
        allowNull: false,
        defaultValue: 'new',
        comment: 'new | contacted | reserved | won | lost',
      },
      assignedToId: {
        ...ref('users', 'SET NULL', true),
        comment: 'Staff member following the lead up',
      },
      ...timestamps,
      ...softDelete,
    },
    indexes: [
      { name: 'idx_leads_mobile_created', fields: ['mobile', 'createdAt'] },
      { name: 'idx_leads_assigned_status', fields: ['assignedToId', 'status'] },
      { name: 'idx_leads_project', fields: ['projectId'] },
      { name: 'idx_leads_created', fields: ['createdAt'] },
    ],
  },
  {
    name: 'lead_notes',
    columns: {
      id,
      leadId: ref('leads', 'CASCADE'),
      authorId: ref('users', 'RESTRICT'),
      body: { type: DataTypes.TEXT, allowNull: false },
      ...timestamps,
    },
    indexes: [{ name: 'idx_lead_notes_lead', fields: ['leadId'] }],
  },
  {
    name: 'sales',
    columns: {
      id,
      projectId: ref('projects', 'RESTRICT'),
      leadId: ref('leads', 'SET NULL', true),
      buyerName: { type: DataTypes.STRING(80), allowNull: false },
      buyerMobile: { type: DataTypes.STRING(10), allowNull: false },
      salespersonId: {
        ...ref('users', 'RESTRICT'),
        comment: 'Who made the sale; their figures count it',
      },
      createdById: {
        ...ref('users', 'RESTRICT'),
        comment:
          'Who recorded the reservation (an Admin may record for others)',
      },
      agreedPrice: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'Agreed base price in halalas; defaults to the listed price',
      },
      status: {
        type: DataTypes.ENUM('reserved', 'completed', 'cancelled'),
        allowNull: false,
        defaultValue: 'reserved',
        comment: 'reserved | completed | cancelled',
      },
      reservedAt: { type: DataTypes.DATE, allowNull: false },
      completedAt: { type: DataTypes.DATE, allowNull: true },
      cancelledAt: { type: DataTypes.DATE, allowNull: true },
      cancelReason: { type: DataTypes.STRING(500), allowNull: true },
      ...timestamps,
      ...softDelete,
    },
    indexes: [
      { name: 'idx_sales_project_status', fields: ['projectId', 'status'] },
      {
        name: 'idx_sales_salesperson_status',
        fields: ['salespersonId', 'status'],
      },
      { name: 'idx_sales_lead', fields: ['leadId'] },
    ],
  },
  {
    name: 'sale_plots',
    columns: {
      id,
      saleId: ref('sales', 'CASCADE'),
      plotId: ref('plots', 'RESTRICT'),
      listedPrice: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: "The plot's price in halalas when it was reserved",
      },
      ...timestamps,
    },
    indexes: [
      {
        name: 'sale_plots_sale_plot_unique',
        fields: ['saleId', 'plotId'],
        unique: true,
      },
      { name: 'idx_sale_plots_plot', fields: ['plotId'] },
    ],
  },
  {
    // No foreign keys on purpose, as in hhc-backend: the log must outlive
    // whatever it describes, and a write to it must never fail on one.
    name: 'activity_logs',
    columns: {
      id,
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
      createdAt: { type: DataTypes.DATE, allowNull: false },
    },
    indexes: [
      {
        name: 'idx_activity_logs_project_created',
        fields: ['projectId', 'createdAt'],
      },
      { name: 'idx_activity_logs_entity', fields: ['entityType', 'entityId'] },
      {
        name: 'idx_activity_logs_actor_created',
        fields: ['actorId', 'createdAt'],
      },
      {
        name: 'idx_activity_logs_action_created',
        fields: ['action', 'createdAt'],
      },
    ],
  },
];

/** PostgreSQL keeps each ENUM as a named type that outlives its table. */
const POSTGRES_ENUM_TYPES = [
  'enum_users_role',
  'enum_plots_use',
  'enum_plots_sale',
  'enum_plots_status',
  'enum_leads_source',
  'enum_leads_status',
  'enum_sales_status',
];

export default {
  up: async (queryInterface: QueryInterface): Promise<void> => {
    for (const table of TABLES) {
      if (!(await queryInterface.tableExists(table.name))) {
        await queryInterface.createTable(table.name, table.columns);
      }
      const existing = (await queryInterface.showIndex(table.name)) as Array<{
        name: string;
      }>;
      for (const index of table.indexes) {
        if (!existing.some((row) => row.name === index.name)) {
          await queryInterface.addIndex(table.name, {
            name: index.name,
            fields: index.fields,
            unique: index.unique ?? false,
          });
        }
      }
    }
  },

  down: async (queryInterface: QueryInterface): Promise<void> => {
    for (const table of [...TABLES].reverse()) {
      if (await queryInterface.tableExists(table.name)) {
        await queryInterface.dropTable(table.name);
      }
    }
    if (queryInterface.sequelize.getDialect() === 'postgres') {
      const pg = queryInterface as QueryInterface & {
        dropEnum: (name: string) => Promise<void>;
      };
      for (const name of POSTGRES_ENUM_TYPES) await pg.dropEnum(name);
    }
  },
};
