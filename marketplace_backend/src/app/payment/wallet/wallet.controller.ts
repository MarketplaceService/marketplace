import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { RequireRoles } from 'src/core/decorators/role-with-guard.decorator';
import type { AuthenticatedRequest } from 'src/core/guards/auth.guard';
import { UserRole } from 'src/shared/types/user-role.enum';
import { ENTRY_TYPES } from './wallet-ledger';
import { WalletService } from './wallet.service';

class Money {
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER) amount: number;
  @IsUUID() requestId: string;
}
class DemoResult {
  @IsIn(['success', 'cancel']) outcome: 'success' | 'cancel';
}
class Page {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;
}
class Directory extends Page {
  @IsOptional() @IsString() @MaxLength(150) search?: string;
  @IsOptional() @IsIn(['true', 'false']) debt?: string;
}
class History extends Page {
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month?: string;
  @IsOptional() @IsIn(ENTRY_TYPES) kind?: string;
  @IsOptional() @IsString() @MaxLength(60) bookingCode?: string;
}

@RequireRoles(UserRole.PROVIDER)
@Controller('provider/wallet')
export class WalletController {
  constructor(private readonly wallets: WalletService) {}

  @Get('ledger')
  async details(@Req() req: AuthenticatedRequest, @Query() query: History) {
    return this.wallets.details(
      await this.wallets.providerId(req.user.id),
      query,
    );
  }

  @Post('withdrawals')
  withdraw(@Req() req: AuthenticatedRequest, @Body() body: Money) {
    return this.wallets.withdraw(req.user.id, body.amount, body.requestId);
  }

  @Post('repayments')
  repay(@Req() req: AuthenticatedRequest, @Body() body: Money) {
    return this.wallets.start(req.user.id, body.amount, body.requestId);
  }

  @Post('repayments/:id/sync')
  sync(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.wallets.sync(req.user.id, id);
  }

  @Post('repayments/:id/demo')
  simulate(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DemoResult,
  ) {
    return this.wallets.sync(req.user.id, id, body.outcome);
  }
}

@RequireRoles(UserRole.ADMIN)
@Controller('admin/provider-wallets')
export class AdminWalletController {
  constructor(private readonly wallets: WalletService) {}

  @Get()
  list(@Query() query: Directory) {
    return this.wallets.overview(
      query.search,
      query.debt === 'true',
      query.page,
    );
  }

  @Get(':providerId')
  details(
    @Param('providerId', ParseUUIDPipe) id: string,
    @Query() query: History,
  ) {
    return this.wallets.details(id, query, true);
  }
}
