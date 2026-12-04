import { DataTypes, Model, Sequelize } from 'sequelize';

/**
 * One signed-in device. Access and refresh tokens carry its id as `sid`, and
 * both JWT strategies refuse a token whose session is revoked, so logging out,
 * deactivating a user or resetting their password ends their sessions at once.
 */
class UserSession extends Model {
  declare id: string;
  declare userId: number;
  declare deviceLabel: string | null;
  declare lastSeenAt: Date;
  declare revokedAt: Date | null;
  /** Refresh-token rotation; see src/modules/auth/refresh-rotation.ts. */
  declare refreshJti: string | null;
  declare previousRefreshJti: string | null;
  declare refreshRotatedAt: Date | null;
  declare refreshExpiresAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;
}

const schema = (sequelize: Sequelize) => {
  return UserSession.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: { type: DataTypes.INTEGER, allowNull: false },
      deviceLabel: {
        type: DataTypes.STRING(255),
        allowNull: true,
        comment: 'User-Agent at sign-in, to tell sessions apart',
      },
      lastSeenAt: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW,
        allowNull: false,
      },
      revokedAt: { type: DataTypes.DATE, allowNull: true },
      refreshJti: { type: DataTypes.STRING(36), allowNull: true },
      previousRefreshJti: { type: DataTypes.STRING(36), allowNull: true },
      refreshRotatedAt: { type: DataTypes.DATE, allowNull: true },
      refreshExpiresAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      sequelize,
      modelName: 'UserSession',
      tableName: 'user_sessions',
      timestamps: true,
      indexes: [
        { name: 'idx_user_sessions_user', fields: ['userId', 'revokedAt'] },
        {
          name: 'idx_user_sessions_refresh_expires_at',
          fields: ['refreshExpiresAt'],
        },
      ],
    },
  );
};

export default schema;
export { UserSession };
