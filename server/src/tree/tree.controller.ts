import {
  Controller,
  Delete,
  Patch,
  Query,
  Post,
  Get,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { NodePatch } from './node-input';
import { TreeService } from './tree.service';
import { Tree, Node, Edge } from '@prisma/client';
import { AuthGuard } from '../auth/auth.guard';
import type { AuthenticatedRequest } from '../auth/auth.types';

type CreateTreeBody = {
  title?: string;
  name?: string;
  description?: string;
};

type ImportDraftBody = {
  impactToken?: string;
  draftId?: string;
  edits?: unknown;
  expectedRevision?: number;
  mode?: 'append' | 'replace';
};

@Controller('trees')
@UseGuards(AuthGuard)
export class TreeController {
  constructor(private readonly treeService: TreeService) {}

  @Post()
  async createTree(
    @Req() req: AuthenticatedRequest,
    @Body() body: CreateTreeBody,
  ): Promise<Tree> {
    return await this.treeService.createTree(
      req.user!,
      body.title ?? body.name ?? 'Untitled Tree',
      body.description,
    );
  }

  @Get(':id')
  async getTree(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return await this.treeService.getTree(req.user!, id);
  }

  @Get(':id/version')
  version(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.treeService.version(req.user!, id);
  }

  @Get(':id/impact')
  impact(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('nodeId') nodeId?: string,
  ) {
    return this.treeService.impact(req.user!, id, nodeId);
  }

  @Get(':id/versions')
  history(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.treeService.history(req.user!, id);
  }

  @Post(':id/versions')
  checkpoint(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: { name: string },
  ) {
    return this.treeService.checkpoint(req.user!, id, body.name);
  }

  @Get(':id/versions/:snapshotId/preview')
  previewRestore(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('snapshotId') snapshotId: string,
  ) {
    return this.treeService.previewRestore(req.user!, id, snapshotId);
  }

  @Post(':id/versions/:snapshotId/restore')
  restore(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('snapshotId') snapshotId: string,
    @Body() body: { expectedRevision: number; impactToken?: string },
  ) {
    return this.treeService.restore(
      req.user!,
      id,
      snapshotId,
      body.expectedRevision,
      body.impactToken,
    );
  }

  @Post(':id/nodes/:nodeId/complete')
  complete(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('nodeId') nodeId: string,
    @Body() body: { version: number },
  ) {
    return this.treeService.complete(req.user!, id, nodeId, body.version);
  }

  @Post(':id/nodes')
  async createNode(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Body()
    body: {
      title: string;
      manualLocked?: boolean;
      metadata?: Record<string, unknown>;
    },
  ): Promise<Node> {
    return await this.treeService.createNode(
      req.user!,
      treeId,
      body.title,
      body.metadata,
      body.manualLocked,
    );
  }

  @Post(':id/edges')
  async createEdge(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Body() body: { sourceNodeId: string; targetNodeId: string },
  ): Promise<Edge> {
    return await this.treeService.createEdge(
      req.user!,
      treeId,
      body.sourceNodeId,
      body.targetNodeId,
    );
  }

  @Delete(':id/nodes/:nodeId')
  async deleteNode(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Param('nodeId') nodeId: string,
    @Query('revision') revision?: string,
    @Query('impactToken') impactToken?: string,
  ): Promise<{ deletedNodeId: string }> {
    return this.treeService.deleteNode(
      req.user!,
      treeId,
      nodeId,
      revision === undefined ? undefined : Number(revision),
      impactToken,
    );
  }

  @Delete(':id/edges/:edgeId')
  async deleteEdge(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Param('edgeId') edgeId: string,
  ): Promise<{ deletedEdgeId: string }> {
    return this.treeService.deleteEdge(req.user!, treeId, edgeId);
  }

  @Post(':id/drafts/preview')
  previewDraft(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Body() body: ImportDraftBody,
  ) {
    return this.treeService.previewDraft(
      req.user!,
      treeId,
      body.draftId ?? '',
      body.edits,
    );
  }

  @Post(':id/drafts/import')
  async importDraft(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Body() body: ImportDraftBody,
  ) {
    return this.treeService.importDraft(
      req.user!,
      treeId,
      body.draftId ?? '',
      body.mode ?? 'append',
      body.expectedRevision,
      body.edits,
      body.impactToken,
    );
  }

  @Patch(':id/nodes/:nodeId')
  async updateNode(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Param('nodeId') nodeId: string,
    @Body()
    body: NodePatch,
  ): Promise<Omit<Node, 'quizPresentation'>> {
    return this.treeService.updateNode(req.user!, treeId, nodeId, body);
  }
}
