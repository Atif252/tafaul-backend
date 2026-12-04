import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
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
import {
  BlockResponseEntity,
  GetBlockResult,
  GetBlocksResult,
} from './blocks.interface';
import { BlocksService } from './blocks.service';
import { UpdateBlockDto } from './dto/update-block.dto';

@ApiBearerAuth('access-token')
@ApiTags('blocks')
@Controller('projects/:slug/blocks')
export class ProjectBlocksController {
  constructor(private readonly blocksService: BlocksService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SALES)
  @Get()
  @ApiOperation({
    summary: "A project's blocks with plot counts by status and area",
  })
  @ApiParam({ name: 'slug', example: 'imtidad-wali-al-ahd-1' })
  async findAll(@Param('slug') slug: string) {
    const rows = await this.blocksService.list(slug);
    return ResponseBuilder.ok<GetBlocksResult>(
      {
        data: {
          blocks: rows.map(
            ({ block, counts }) => new BlockResponseEntity(block, counts),
          ),
        },
      },
      'Blocks fetched successfully',
    );
  }
}

@ApiBearerAuth('access-token')
@ApiTags('blocks')
@Controller('blocks')
export class BlocksController {
  constructor(private readonly blocksService: BlocksService) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Patch(':id')
  @ApiOperation({ summary: "Set a block-sold-whole's price" })
  @ApiParam({ name: 'id', type: Number })
  async update(
    @Req() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateBlockDto,
  ) {
    const { block, counts } = await this.blocksService.updatePrice(
      req.user,
      id,
      dto.price,
    );
    return ResponseBuilder.ok<GetBlockResult>(
      { data: { block: new BlockResponseEntity(block, counts) } },
      'Block updated',
    );
  }
}
