import { DataTypes, Model, Sequelize } from 'sequelize';
import { LeadSource, LeadStatus } from '../../common/Enums/lead.enum';

/** Someone interested in buying: from the site's interest form or typed in by staff. */
class Lead extends Model {
  declare id: number;
  declare projectId: number | null;
  declare plotText: string | null;
  declare name: string;
  declare mobile: string;
  declare broker: string | null;
  declare consentText: string | null;
  declare source: LeadSource;
  declare status: LeadStatus;
  declare assignedToId: number | null;
  declare anonymisedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;
  declare deletedAt: Date | null;
}

const schema = (sequelize: Sequelize) => {
  return Lead.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      projectId: {
        type: DataTypes.INTEGER,
        allowNull: true,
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
        comment: "Saudi mobile, normalised to 05XXXXXXXX ('' once anonymised)",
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
        type: DataTypes.ENUM(...Object.values(LeadSource)),
        allowNull: false,
        comment: 'form | manual',
      },
      status: {
        type: DataTypes.ENUM(...Object.values(LeadStatus)),
        allowNull: false,
        defaultValue: LeadStatus.NEW,
        comment: 'new | contacted | reserved | won | lost',
      },
      assignedToId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        comment: 'Staff member following the lead up',
      },
      anonymisedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment:
          'When the lead was anonymised (name replaced; mobile, broker, plot text and notes removed)',
      },
    },
    {
      sequelize,
      modelName: 'Lead',
      tableName: 'leads',
      timestamps: true,
      paranoid: true,
      indexes: [
        { name: 'idx_leads_mobile_created', fields: ['mobile', 'createdAt'] },
        {
          name: 'idx_leads_assigned_status',
          fields: ['assignedToId', 'status'],
        },
        { name: 'idx_leads_project', fields: ['projectId'] },
        { name: 'idx_leads_created', fields: ['createdAt'] },
      ],
    },
  );
};

export default schema;
export { Lead };
