import { DataTypes, Model, Sequelize } from 'sequelize';
import { PlotSale, PlotStatus, PlotUse } from '../../common/Enums/plot.enum';

export interface PlotSides {
  north?: number;
  south?: number;
  east?: number;
  west?: number;
}

class Plot extends Model {
  declare id: number;
  declare projectId: number;
  declare blockId: number;
  declare no: number;
  declare use: PlotUse;
  declare sale: PlotSale;
  declare status: PlotStatus;
  declare area: number | string | null;
  /** Halalas. Null = not priced. */
  declare price: number | string | null;
  declare frontage: number | string | null;
  declare sides: PlotSides | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

const schema = (sequelize: Sequelize) => {
  return Plot.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      projectId: { type: DataTypes.INTEGER, allowNull: false },
      blockId: { type: DataTypes.INTEGER, allowNull: false },
      no: {
        type: DataTypes.INTEGER,
        allowNull: false,
        comment: 'Plot number on the plan, unique within the project',
      },
      use: {
        type: DataTypes.ENUM(...Object.values(PlotUse)),
        allowNull: false,
        comment: 'residential | mixed',
      },
      sale: {
        type: DataTypes.ENUM(...Object.values(PlotSale)),
        allowNull: false,
        defaultValue: PlotSale.INDIVIDUAL,
        comment: 'individual | developer | block (only with its whole block)',
      },
      status: {
        type: DataTypes.ENUM(...Object.values(PlotStatus)),
        allowNull: false,
        defaultValue: PlotStatus.AVAILABLE,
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
    },
    {
      sequelize,
      modelName: 'Plot',
      tableName: 'plots',
      timestamps: true,
      indexes: [
        {
          name: 'plots_project_no_unique',
          unique: true,
          fields: ['projectId', 'no'],
        },
        { name: 'idx_plots_project_status', fields: ['projectId', 'status'] },
        { name: 'idx_plots_block', fields: ['blockId'] },
      ],
    },
  );
};

export default schema;
export { Plot };
