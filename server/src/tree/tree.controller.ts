import {
  Controller,
  Delete,
  Patch,
  Post,
  Get,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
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
  draftId?: string;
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

  @Post(':id/nodes')
  async createNode(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Body() body: { title: string; metadata?: Record<string, unknown> },
  ): Promise<Node> {
    return await this.treeService.createNode(
      req.user!,
      treeId,
      body.title,
      body.metadata,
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
  ): Promise<{ deletedNodeId: string }> {
    return this.treeService.deleteNode(req.user!, treeId, nodeId);
  }

  @Delete(':id/edges/:edgeId')
  async deleteEdge(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Param('edgeId') edgeId: string,
  ): Promise<{ deletedEdgeId: string }> {
    return this.treeService.deleteEdge(req.user!, treeId, edgeId);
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
      body.mode === 'replace' ? 'replace' : 'append',
    );
  }

  @Patch(':id/nodes/:nodeId')
  async updateNode(
    @Req() req: AuthenticatedRequest,
    @Param('id') treeId: string,
    @Param('nodeId') nodeId: string,
    @Body()
    body: { title?: string; metadata?: Record<string, unknown> },
  ): Promise<Node> {
    return this.treeService.updateNode(req.user!, treeId, nodeId, {
      title: body.title,
      metadata: body.metadata,
    });
  }
}
