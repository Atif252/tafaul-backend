import { DataTypes, Model, Sequelize } from 'sequelize';
import { UserRole } from '../../common/Enums/user.enum';

/** A member of staff. Created by an Admin; never self-registered. */
class User extends Model {
  declare id: number;
  declare name: string;
  declare email: string;
  declare phone: string | null;
  declare role: UserRole;
  declare password: string;
  declare isActive: boolean;
  declare mustChangePassword: boolean;
  declare lastLoggedInAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;
  declare deletedAt: Date | null;
}

const schema = (sequelize: Sequelize) => {
  return User.init(
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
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
        type: DataTypes.ENUM(...Object.values(UserRole)),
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
    },
    {
      sequelize,
      modelName: 'User',
      tableName: 'users',
      timestamps: true,
      paranoid: true,
      defaultScope: { attributes: { exclude: ['password'] } },
      scopes: { withPassword: { attributes: { include: ['password'] } } },
      indexes: [
        { name: 'users_email_unique', unique: true, fields: ['email'] },
        { name: 'idx_users_role', fields: ['role'] },
      ],
    },
  );
};

export default schema;
export { User };
