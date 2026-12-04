import { DataTypes, Model, Sequelize } from 'sequelize';
import { SaleStatus } from '../../common/Enums/sale.enum';

/** A reservation that becomes a sale, or is cancelled. Its plots are in sale_plots. */
class Sale extends Model {
  declare id: number;
  declare projectId: number;
  declare leadId: number | null;
  declare buyerName: string;
  declare buyerMobile: string;
  declare salespersonId: number;
  declare createdById: number;
  /** Halalas. */
  declare agreedPrice: number | string | null;
  declare status: SaleStatus;
  declare reservedAt: Date;
  declare completedAt: Date | null;
  declare cancelledAt: Date | null;
  declare cancelReason: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;
  declare deletedAt: Date | null;
}

const schema = (sequelize: Sequelize) => {
  return Sale.init(
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
      projectId: { type: DataTypes.INTEGER, allowNull: false },
      leadId: { type: DataTypes.INTEGER, allowNull: true },
      buyerName: { type: DataTypes.STRING(80), allowNull: false },
      buyerMobile: { type: DataTypes.STRING(10), allowNull: false },
      salespersonId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        comment: 'Who made the sale; their figures count it',
      },
      createdById: {
        type: DataTypes.INTEGER,
        allowNull: false,
        comment:
          'Who recorded the reservation (an Admin may record for others)',
      },
      agreedPrice: {
        type: DataTypes.BIGINT,
        allowNull: true,
        comment: 'Agreed base price in halalas; defaults to the listed price',
      },
      status: {
        type: DataTypes.ENUM(...Object.values(SaleStatus)),
        allowNull: false,
        defaultValue: SaleStatus.RESERVED,
        comment: 'reserved | completed | cancelled',
      },
      reservedAt: { type: DataTypes.DATE, allowNull: false },
      completedAt: { type: DataTypes.DATE, allowNull: true },
      cancelledAt: { type: DataTypes.DATE, allowNull: true },
      cancelReason: { type: DataTypes.STRING(500), allowNull: true },
    },
    {
      sequelize,
      modelName: 'Sale',
      tableName: 'sales',
      timestamps: true,
      paranoid: true,
      indexes: [
        { name: 'idx_sales_project_status', fields: ['projectId', 'status'] },
        {
          name: 'idx_sales_salesperson_status',
          fields: ['salespersonId', 'status'],
        },
        { name: 'idx_sales_lead', fields: ['leadId'] },
      ],
    },
  );
};

export default schema;
export { Sale };
