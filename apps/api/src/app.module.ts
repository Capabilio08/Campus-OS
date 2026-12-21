import { Module, type DynamicModule } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AUTH_DEPS, AuthGuard, type AuthDeps } from './platform/auth.guard';
import { MeController } from './me.controller';
import { AcademicsController } from './modules/academics.controller';
import { CollegeController } from './modules/college.controller';
import { HrController } from './modules/hr.controller';
import { OpsController } from './modules/ops.controller';
import { RulesController } from './modules/rules.controller';
import { FinanceController } from './modules/finance.controller';
import { ExpensesController } from './modules/expenses.controller';
import { ReportsController } from './modules/reports.controller';
import { StudentProfileController } from './modules/student-profile.controller';
import { PortalController } from './modules/portal.controller';
import { DocumentsController } from './modules/documents.controller';
import { FILE_STORE, type FileStore } from './modules/documents/file-store';
import { InsightsController } from './modules/insights.controller';
import { PII, type PiiCrypto } from './platform/pii';
import { IDENTITY, MembersController, type IdentityDeps } from './members.controller';

@Module({})
export class AppModule {
  static register(deps: AuthDeps, identity: IdentityDeps, pii: PiiCrypto, store: FileStore): DynamicModule {
    return {
      module: AppModule,
      controllers: [MeController, MembersController, CollegeController, InsightsController, DocumentsController, AcademicsController, HrController, StudentProfileController, PortalController, OpsController, ReportsController, ExpensesController, FinanceController, RulesController],
      providers: [{ provide: AUTH_DEPS, useValue: deps }, { provide: IDENTITY, useValue: identity }, { provide: PII, useValue: pii }, { provide: FILE_STORE, useValue: store }, Reflector, AuthGuard],
    };
  }
}
