import { DataTypes, Model, Sequelize } from 'sequelize';

class LeadNote extends Model {
  declare id: number;
  declare leadId: number;
  declare authorId: number;
  declare body: string;
  declare createdAt: Date;
  declare updatedAt: Date;
}

const schema = (sequelize: Sequelize) => {
  return LeadNote.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      leadId: { type: DataTypes.INTEGER, allowNull: false },
      authorId: { type: DataTypes.INTEGER, allowNull: false },
      body: { type: DataTypes.TEXT, allowNull: false },
    },
    {
      sequelize,
      modelName: 'LeadNote',
      tableName: 'lead_notes',
      timestamps: true,
      indexes: [{ name: 'idx_lead_notes_lead', fields: ['leadId'] }],
    },
  );
};

export default schema;
export { LeadNote };
