import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { ResponseBuilder } from 'src/shared/response-builder';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { JwtRefreshGuard } from 'src/common/guards/jwt-refresh.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { UserRole } from 'src/common/Enums/user.enum';
import { AuthRequest } from 'src/common/interface/auth-request.interface';
import { User, UserResponseEntity } from '../users/users.interface';
import {
  AuthResponseEntity,
  LoginResult,
  MeResult,
  RefreshResult,
} from './auth.interface';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  // authz: public - the sign-in itself; brute force is held by the strict /auth/login rate limiter
  @Post('login')
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiBody({ type: LoginDto })
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const user = await this.authService.validateUser(dto.email, dto.password);
    const tokens = await this.authService.createSessionAndSignTokens(
      { id: user.id, email: user.email, role: user.role },
      req.get('user-agent'),
    );
    const { password: _password, ...profile } = user.toJSON<
      User & { password: string }
    >();

    return ResponseBuilder.ok<LoginResult>(
      {
        data: {
          tokens: new AuthResponseEntity(tokens),
          user: new UserResponseEntity(profile),
        },
      },
      'Login successful',
    );
  }

  // authz: public - JwtRefreshGuard verifies the refresh token and its session; no access token exists at this point
  @UseGuards(JwtRefreshGuard)
  @Post('refresh-token')
  @ApiBody({ type: RefreshTokenDto })
  @ApiOperation({
    summary:
      'Exchange a refresh token for a new pair (rotation; a reused token ends the session)',
  })
  async refreshToken(@Req() req: AuthRequest) {
    const tokens = await this.authService.refresh(
      {
        id: req.user.id,
        email: req.user.email,
        role: req.user.role,
        sid: req.user.sid,
      },
      req.user.jti,
    );
    return ResponseBuilder.ok<RefreshResult>(
      { data: { tokens: new AuthResponseEntity(tokens) } },
      'Token refreshed successfully',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Post('logout')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'End the caller’s session' })
  async logout(@Req() req: AuthRequest) {
    if (req.user.sid) await this.authService.logout(req.user.sid);
    return ResponseBuilder.ok({ data: null }, 'Logged out');
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'The signed-in staff member' })
  async me(@Req() req: AuthRequest) {
    const user: User = await this.authService.me(req.user.id);
    return ResponseBuilder.ok<MeResult>(
      { data: { user: new UserResponseEntity(user) } },
      'Profile fetched successfully',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Patch('change-password')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Change your own password (ends your other sessions)',
  })
  @ApiBody({ type: ChangePasswordDto })
  async changePassword(
    @Req() req: AuthRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.authService.changePassword(
      req.user,
      dto.currentPassword,
      dto.newPassword,
    );
    return ResponseBuilder.ok({ data: null }, 'Password changed successfully');
  }
}
