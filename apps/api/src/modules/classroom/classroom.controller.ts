import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import {
  CreateClassroomRequestSchema,
  RespondClassroomRequestSchema,
  SendDiscussionMessageRequestSchema,
  type CreateClassroomRequest,
  type RespondClassroomRequest,
  type SendDiscussionMessageRequest,
} from "@studyos/protocol";
import { ZodValidationPipe } from "../../common/zod-validation.pipe";
import { ProfileContextService } from "../../common/profile-context.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentAccount } from "../auth/current-account.decorator";
import type { AuthenticatedAccount } from "../auth/auth.types";
import { ClassroomService } from "./classroom.service";

@UseGuards(JwtAuthGuard)
@Controller("classrooms")
export class ClassroomController {
  constructor(
    private readonly profileContext: ProfileContextService,
    private readonly classroomService: ClassroomService
  ) {}

  @Get("active")
  async listActive(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId?: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.classroomService.listActiveSessions(profile.id);
  }

  @Post()
  async create(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Body(new ZodValidationPipe(CreateClassroomRequestSchema))
    body: CreateClassroomRequest
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.classroomService.createOrResume(
      account.accountId,
      profile.id,
      body
    );
  }

  @Get(":sessionId")
  async get(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("sessionId") sessionId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.classroomService.getSession(profile.id, sessionId);
  }

  @Post(":sessionId/respond")
  async respond(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Headers("accept") acceptHeader: string | undefined,
    @Param("sessionId") sessionId: string,
    @Body(new ZodValidationPipe(RespondClassroomRequestSchema))
    body: RespondClassroomRequest,
    @Res() res: Response
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );

    const wantsSse = acceptHeader?.includes("text/event-stream");
    if (!wantsSse) {
      const outcome = await this.classroomService.respond(
        account.accountId,
        profile.id,
        sessionId,
        body
      );
      res.json(outcome);
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const outcome = await this.classroomService.respond(
        account.accountId,
        profile.id,
        sessionId,
        body
      );
      writeEvent("stage_update", outcome.stageUpdate);
      for (const block of outcome.turn.blocks) {
        writeEvent("block", block);
      }
      writeEvent("mastery_preview", outcome.masteryPreview);
      if (outcome.sessionCompleted) {
        writeEvent("session_completed", outcome.sessionCompleted);
      }
      writeEvent("done", { turnId: outcome.turn.id });
    } catch (err) {
      writeEvent("error", {
        code: "CLASSROOM_ERROR",
        message: err instanceof Error ? err.message : "课堂响应失败",
      });
    } finally {
      res.end();
    }
  }

  @Post(":sessionId/complete")
  async complete(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("sessionId") sessionId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.classroomService.completeSession(
      account.accountId,
      profile.id,
      sessionId
    );
  }

  @Get(":sessionId/discussion")
  async getDiscussion(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("sessionId") sessionId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.classroomService.getDiscussionMessages(profile.id, sessionId);
  }

  @Delete(":sessionId/discussion")
  async clearDiscussion(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Param("sessionId") sessionId: string
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );
    return this.classroomService.clearDiscussionMessages(profile.id, sessionId);
  }

  @Post(":sessionId/discussion")
  async sendDiscussion(
    @CurrentAccount() account: AuthenticatedAccount,
    @Headers("x-learner-profile-id") profileId: string | undefined,
    @Headers("accept") acceptHeader: string | undefined,
    @Param("sessionId") sessionId: string,
    @Body(new ZodValidationPipe(SendDiscussionMessageRequestSchema))
    body: SendDiscussionMessageRequest,
    @Res() res: Response
  ) {
    const profile = await this.profileContext.resolveProfile(
      account.accountId,
      profileId
    );

    const wantsSse = acceptHeader?.includes("text/event-stream");
    if (!wantsSse) {
      let userMessage = null;
      let assistantMessage = null;
      for await (const event of this.classroomService.streamDiscussionMessage(
        account.accountId,
        profile.id,
        sessionId,
        body
      )) {
        if (event.type === "user_message") userMessage = event.message;
        else if (event.type === "done") assistantMessage = event.message;
      }
      res.json({ userMessage, assistantMessage });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      for await (const event of this.classroomService.streamDiscussionMessage(
        account.accountId,
        profile.id,
        sessionId,
        body
      )) {
        if (event.type === "user_message") {
          writeEvent("user_message", event.message);
        } else if (event.type === "delta") {
          writeEvent("delta", { delta: event.delta });
        } else if (event.type === "done") {
          writeEvent("done", event.message);
        }
      }
    } catch (err) {
      writeEvent("error", {
        code: "DISCUSSION_ERROR",
        message: err instanceof Error ? err.message : "课后讨论响应失败",
      });
    } finally {
      res.end();
    }
  }
}
