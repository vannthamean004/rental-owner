import { Router } from 'express';
import {
  ChatMessageRepositoryError
} from '../repositories/chat-message-repository.js';

const MAX_MESSAGE_LENGTH = 4000;

function validateMessage(body) {
  if (
    typeof body !== 'string' ||
    body.trim().length === 0 ||
    body.trim().length > MAX_MESSAGE_LENGTH
  ) {
    return false;
  }
  return true;
}

function chatErrorResponse(res, error) {
  if (!(error instanceof ChatMessageRepositoryError)) return null;
  if (
    error.code === 'INVALID_CHAT_MESSAGE' ||
    error.code === 'INVALID_CHAT_CHANNEL'
  ) {
    return res.status(400).json({
      success: false,
      data: null,
      error: {
        code: error.code,
        message: error.message
      }
    });
  }
  return null;
}

export function createChatRouter({
  chatMessageRepository
}) {
  if (!chatMessageRepository) {
    throw new Error('Chat message repository is required');
  }
  const router = Router();

  router.get('/conversations', async (req, res, next) => {
    try {
      const conversations =
        await chatMessageRepository.listConversationsByOwner(req.ownerId);
      return res.status(200).json({
        success: true,
        data: { conversations },
        error: null
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/conversations/:tenantId/messages', async (req, res, next) => {
    const tenantId = Number(req.params.tenantId);
    if (!Number.isSafeInteger(tenantId) || tenantId <= 0) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'INVALID_TENANT_ID',
          message: 'A valid tenant ID is required'
        }
      });
    }

    try {
      const messages =
        await chatMessageRepository.listMessagesByOwner(
          req.ownerId,
          tenantId
        );
      if (!messages) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'CHAT_CONVERSATION_NOT_FOUND',
            message: 'Chat conversation not found'
          }
        });
      }
      return res.status(200).json({
        success: true,
        data: { tenantId, messages },
        error: null
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/conversations/:tenantId/messages', async (req, res, next) => {
    const tenantId = Number(req.params.tenantId);
    if (!Number.isSafeInteger(tenantId) || tenantId <= 0) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'INVALID_TENANT_ID',
          message: 'A valid tenant ID is required'
        }
      });
    }
    if (!validateMessage(req.body?.body)) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'INVALID_CHAT_MESSAGE',
          message: `Message must contain 1 to ${MAX_MESSAGE_LENGTH} characters`
        }
      });
    }
    try {
      const created = await chatMessageRepository.createOwnerMessage(
        req.ownerId,
        tenantId,
        req.body.body
      );
      if (!created) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'CHAT_CONVERSATION_NOT_FOUND',
            message: 'Chat conversation not found'
          }
        });
      }

      return res.status(201).json({
        success: true,
        data: {
          message: {
            ...created.message,
            telegramDeliveryStatus: 'not_applicable'
          }
        },
        error: null
      });
    } catch (error) {
      const response = chatErrorResponse(res, error);
      if (response) return response;
      return next(error);
    }
  });

  return router;
}
