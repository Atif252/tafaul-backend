import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from 'src/common/decorators/roles.decorator';
import { UserRole } from 'src/common/Enums/user.enum';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { AuthRequest } from 'src/common/interface/auth-request.interface';
import { ResponseBuilder } from 'src/shared/response-builder';
import { validatePaginationParams } from 'src/shared/validator';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersParamsDto } from './dto/users-params.dto';
import {
  GetUserResult,
  GetUsersResult,
  UserResponseEntity,
  UserWithPasswordResult,
  UserWithStatsResponseEntity,
} from './users.interface';
import { UsersService } from './users.service';

/** Staff accounts. Admin only, every route. */
@ApiBearerAuth('access-token')
@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Get()
  @ApiOperation({
    summary:
      'Staff list, each with leads assigned, open reservations, completed sales and their value',
  })
  async findAll(@Query() query: UsersParamsDto) {
    const paging = validatePaginationParams(query);
    const orderBy = paging.orderBy ?? 'name';
    const { count, rows } = await this.usersService.findAll(query, {
      ...paging,
      orderBy,
    });
    return ResponseBuilder.ok<GetUsersResult>(
      {
        data: {
          count,
          offset: paging.offset,
          limit: paging.limit,
          orderBy,
          order: paging.order,
          users: rows.map(
            ({ user, stats }) => new UserWithStatsResponseEntity(user, stats),
          ),
        },
      },
      'Staff list fetched successfully',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Post()
  @ApiOperation({
    summary:
      'Create a staff account. The temporary password is in the response, once.',
  })
  async create(@Req() req: AuthRequest, @Body() dto: CreateUserDto) {
    const { user, temporaryPassword } = await this.usersService.create(
      req.user,
      dto,
    );
    return ResponseBuilder.ok<UserWithPasswordResult>(
      { data: { user: new UserResponseEntity(user), temporaryPassword } },
      'Staff account created',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id')
  @ApiOperation({ summary: 'Change name, phone or role' })
  @ApiParam({ name: 'id', type: Number })
  async update(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
  ) {
    const user = await this.usersService.update(req.user, id, dto);
    return ResponseBuilder.ok<GetUserResult>(
      { data: { user: new UserResponseEntity(user) } },
      'Staff account updated',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id/deactivate')
  @ApiOperation({ summary: 'Deactivate an account and end its sessions' })
  @ApiParam({ name: 'id', type: Number })
  async deactivate(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const user = await this.usersService.deactivate(req.user, id);
    return ResponseBuilder.ok<GetUserResult>(
      { data: { user: new UserResponseEntity(user) } },
      'Staff account deactivated',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id/activate')
  @ApiOperation({ summary: 'Reactivate an account' })
  @ApiParam({ name: 'id', type: Number })
  async activate(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const user = await this.usersService.activate(req.user, id);
    return ResponseBuilder.ok<GetUserResult>(
      { data: { user: new UserResponseEntity(user) } },
      'Staff account reactivated',
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Delete(':id')
  @ApiOperation({
    summary:
      'Delete an account with no leads or sales (soft delete; ends its sessions)',
  })
  @ApiParam({ name: 'id', type: Number })
  async remove(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    await this.usersService.remove(req.user, id);
    return ResponseBuilder.ok({ data: { id } }, 'Staff account deleted');
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Post(':id/reset-password')
  @ApiOperation({
    summary:
      'Give someone a new temporary password (returned once) and end their sessions',
  })
  @ApiParam({ name: 'id', type: Number })
  async resetPassword(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const { user, temporaryPassword } = await this.usersService.resetPassword(
      req.user,
      id,
    );
    return ResponseBuilder.ok<UserWithPasswordResult>(
      { data: { user: new UserResponseEntity(user), temporaryPassword } },
      'Temporary password issued',
    );
  }
}
