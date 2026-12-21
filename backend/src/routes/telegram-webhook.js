import { Router } from 'express';
import {
  parseTelegramCommand,
  TELEGRAM_MAINTENANCE_PROMPT,
  telegramMiniAppInlineKeyboard,
  telegramReplyKeyboard,
  telegramLinkPromptResponse,
  telegramStartResponse,
  verifyTelegramWebhookSecret
} from '../services/telegram-api.js';
import {
  validateTelegramLinkCodeFormat
} from '../services/telegram-link.js';
import {
  TelegramLeaseError,
  findTelegramLease,
  formatTelegramLeaseDetail
} from '../services/telegram-lease.js';
import {
  TelegramBillsError,
  findTelegramInvoices,
  formatTelegramBillsDetail
} from '../services/telegram-bills.js';
import {
  TelegramPaymentsError,
  createTelegramPaymentQr,
  findTelegramUnpaidInvoices,
  findTelegramPayments,
  formatTelegramPayableInvoices,
  formatTelegramPayQrCaption,
  formatTelegramPaymentsDetail,
  telegramPayableInvoiceKeyboard
} from '../services/telegram-payments.js';
import {
  TelegramMaintenanceError,
  findTelegramMaintenanceRequests,
  formatTelegramMaintenanceDetail
} from '../services/telegram-maintenance.js';
import {
  createTelegramWebhookSecretToken,
  sendTelegramMessage,
  sendTelegramPhoto
} from '../services/telegram-bot.js';

export function createTelegramWebhookRouter({
  telegramLinkRepository,
  pool,
  webhookSecret,
  maintenanceRequestRepository,
  paymentRepository,
  abaPayWayClient,
  botToken,
  webAppUrl,
  messageSender = sendTelegramMessage,
  photoSender = sendTelegramPhoto,
  chatMessageRepository,
  logger
}) {
  if (!telegramLinkRepository) {
    throw new Error('Telegram link repository is required');
  }

  const router = Router();
  const expectedWebhookSecret = botToken && webhookSecret
    ? createTelegramWebhookSecretToken(webhookSecret)
    : webhookSecret;
  const defaultReplyKeyboard = () => telegramReplyKeyboard();

  router.post('/', async (req, res, next) => {
    try {
      if (botToken && !webhookSecret) {
        return res.status(503).json({
          success: false,
          data: null,
          error: {
            code: 'TELEGRAM_WEBHOOK_NOT_CONFIGURED',
            message: 'Telegram webhook secret is not configured'
          }
        });
      }

      if (
        webhookSecret &&
        !verifyTelegramWebhookSecret(
          req.get('x-telegram-bot-api-secret-token'),
          expectedWebhookSecret
        )
      ) {
        return res.status(401).json({
          success: false,
          data: null,
          error: {
            code: 'INVALID_TELEGRAM_WEBHOOK_SECRET',
            message: 'Telegram webhook secret is invalid'
          }
        });
      }

      const parsed = parseTelegramCommand(req.body);
      if (!parsed.telegramUserId) {
        return res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'INVALID_TELEGRAM_UPDATE',
            message: 'Telegram update is missing a valid user'
          }
        });
      }

      const chat = req.body?.message?.chat;
      if (
        botToken &&
        (
          chat?.type !== 'private' ||
          String(chat.id) !== String(parsed.telegramUserId)
        )
      ) {
        return res.status(200).json({
          success: true,
          data: {
            ignored: true
          },
          error: null
        });
      }

      const chatId = chat?.id;
      const jsonResponse = res.json.bind(res);
      res.json = (body) => {
        const replyText =
          body?.data?.replyText ||
          body?.error?.message;
        const replyMarkup =
          body?.data?.replyMarkup || defaultReplyKeyboard();
        const photoData = body?.data?.photoData;
        const parseMode = body?.data?.parseMode;
        const miniAppKeyboard = parsed.command === 'start'
          ? telegramMiniAppInlineKeyboard(webAppUrl)
          : null;
        if (botToken && chatId && replyText) {
          res.status(200);
          void Promise.resolve()
            .then(async () => {
              if (photoData) {
                await photoSender({
                  token: botToken,
                  chatId,
                  photoData,
                  caption: replyText,
                  ...(replyMarkup ? { replyMarkup } : {}),
                  ...(parseMode ? { parseMode } : {})
                });
              } else {
                await messageSender({
                  token: botToken,
                  chatId,
                  text: replyText,
                  ...(replyMarkup ? { replyMarkup } : {}),
                  ...(parseMode ? { parseMode } : {})
                });
              }
              if (miniAppKeyboard) {
                await messageSender({
                  token: botToken,
                  chatId,
                  text: '📱 ចុចប៊ូតុងខាងក្រោមដើម្បីបើកកម្មវិធី Rental Owner។',
                  replyMarkup: miniAppKeyboard
                });
              }
            })
            .catch((error) => {
              logger?.error('telegram_message_send_failed', {
                requestId: req.requestId,
                code: error.code || 'TELEGRAM_BOT_API_ERROR',
                method: error.method,
                status: error.status
              });
            });
        }
        return jsonResponse(body);
      };

      if (parsed.command === 'start') {
        return res.status(200).json({
          success: true,
          data: {
            telegramUserId: parsed.telegramUserId,
            replyText: telegramStartResponse(),
            replyMarkup: defaultReplyKeyboard()
          },
          error: null
        });
      }

      if (parsed.command === 'link') {
        if (!parsed.argument) {
          return res.status(400).json({
            success: false,
            data: null,
            error: {
              code: 'INVALID_LINK_CODE',
              message: telegramLinkPromptResponse()
            }
          });
        }

        try {
          validateTelegramLinkCodeFormat(parsed.argument);
          const linked = await telegramLinkRepository.consume(
            0,
            parsed.argument,
            parsed.telegramUserId
          );

          return res.status(200).json({
            success: true,
            data: {
              telegramUserId: parsed.telegramUserId,
              tenantId: linked.tenantId,
              replyText: 'Telegram account linked successfully.',
              replyMarkup: defaultReplyKeyboard()
            },
            error: null
          });
        } catch (error) {
          const code = error.code;
          if (
            ![
              'INVALID_LINK_CODE',
              'LINK_CODE_EXPIRED',
              'LINK_CODE_REUSED',
              'LINK_CODE_REVOKED',
              'TELEGRAM_ACCOUNT_LINKED'
            ].includes(code)
          ) {
            return next(error);
          }

          const message =
            code === 'LINK_CODE_EXPIRED'
              ? 'Link code has expired.'
              : code === 'LINK_CODE_REUSED'
                ? 'Link code has already been used.'
                : code === 'LINK_CODE_REVOKED'
                  ? 'Link code has been revoked.'
                  : code === 'TELEGRAM_ACCOUNT_LINKED'
                    ? 'Telegram account is already linked to another tenant.'
                    : 'Link code is invalid.';

          return res.status(
            code === 'TELEGRAM_ACCOUNT_LINKED'
              ? 409
              : 400
          ).json({
            success: false,
            data: null,
            error: {
              code,
              message
            }
          });
        }
      }

      if (parsed.command === 'maintenance_prompt') {
        return res.status(200).json({
          success: true,
          data: {
            telegramUserId: parsed.telegramUserId,
            replyText: TELEGRAM_MAINTENANCE_PROMPT,
            replyMarkup: defaultReplyKeyboard()
          },
          error: null
        });
      }

      if (
        parsed.command === 'maintenance_status'
      ) {
        if (!pool) {
          return res.status(503).json({
            success: false,
            data: null,
            error: {
              code: 'MAINTENANCE_SERVICE_UNAVAILABLE',
              message: 'Maintenance service is unavailable'
            }
          });
        }
        try {
          const data =
            await findTelegramMaintenanceRequests(
              pool,
              parsed.telegramUserId
            );
          return res.status(200).json({
            success: true,
            data: {
              telegramUserId: parsed.telegramUserId,
              tenantId: data.tenantId,
              requests: data.requests,
              replyText: formatTelegramMaintenanceDetail(data),
              parseMode: 'HTML'
            },
            error: null
          });
        } catch (error) {
          const code =
            error instanceof TelegramMaintenanceError
              ? error.code
              : 'MAINTENANCE_SERVICE_ERROR';
          return res.status(
            code === 'UNLINKED_TELEGRAM_ACCOUNT'
              ? 403
              : 404
          ).json({
            success: false,
            data: null,
            error: {
              code,
              message:
                code === 'UNLINKED_TELEGRAM_ACCOUNT'
                  ? 'Telegram account is not linked.'
                  : 'Unable to retrieve maintenance requests.'
            }
          });
        }
      }

      if (parsed.command === 'maintenance') {
        if (
          !pool ||
          !maintenanceRequestRepository
        ) {
          return res.status(503).json({
            success: false,
            data: null,
            error: {
              code: 'MAINTENANCE_SERVICE_UNAVAILABLE',
              message: 'Maintenance service is unavailable'
            }
          });
        }
        if (!parsed.argument) {
          return res.status(400).json({
            success: false,
            data: null,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Maintenance description is required'
            }
          });
        }
        try {
          const [linkRows] = await pool.query(
            `SELECT tenant_id
             FROM telegram_links
             WHERE telegram_user_id = ? AND status = 'used'
             LIMIT 1`,
            [parsed.telegramUserId]
          );
          if (!linkRows[0]) {
            return res.status(403).json({
              success: false,
              data: null,
              error: {
                code: 'UNLINKED_TELEGRAM_ACCOUNT',
                message: 'Telegram account is not linked.'
              }
            });
          }
          const photos = req.body?.message?.photo;
          const imageUrl =
            Array.isArray(photos) && photos.length
              ? `telegram-file:${photos.at(-1).file_id}`
              : null;
          const request =
            await maintenanceRequestRepository.createForTenant(
              Number(linkRows[0].tenant_id),
              {
                description: parsed.argument,
                imageUrl
              }
            );
          return res.status(201).json({
            success: true,
            data: {
              telegramUserId: parsed.telegramUserId,
              tenantId: Number(linkRows[0].tenant_id),
              request,
              replyText:
                `Maintenance request ${request.id} created (${request.status}).`
            },
            error: null
          });
        } catch (error) {
          return res.status(
            error.code === 'LEASE_NOT_FOUND'
              ? 400
              : 400
          ).json({
            success: false,
            data: null,
            error: {
              code: error.code || 'VALIDATION_ERROR',
              message: error.message || 'Unable to create maintenance request'
            }
          });
        }
      }

      if (parsed.command === 'lease') {
        if (!pool) {
          return res.status(503).json({
            success: false,
            data: null,
            error: {
              code: 'LEASE_SERVICE_UNAVAILABLE',
              message: 'Lease service is unavailable'
            }
          });
        }

        try {
          const detail = await findTelegramLease(
            pool,
            parsed.telegramUserId
          );
          return res.status(200).json({
            success: true,
            data: {
              telegramUserId: parsed.telegramUserId,
              tenantId: detail.tenantId,
              unitId: detail.unitId,
              replyText: formatTelegramLeaseDetail(detail),
              parseMode: 'HTML'
            },
            error: null
          });
        } catch (error) {
          const code =
            error instanceof TelegramLeaseError
              ? error.code
              : 'LEASE_SERVICE_ERROR';
          const message =
            code === 'UNLINKED_TELEGRAM_ACCOUNT'
              ? 'Telegram account is not linked.'
              : code === 'LEASE_NOT_FOUND'
                ? 'No lease is available for this Telegram account.'
                : 'Unable to retrieve lease information.';

          return res.status(
            code === 'UNLINKED_TELEGRAM_ACCOUNT'
              ? 403
              : 404
          ).json({
            success: false,
            data: null,
            error: {
              code,
              message
            }
          });
        }
      }

      if (parsed.command === 'pay') {
        if (!pool || !paymentRepository || !abaPayWayClient) {
          return res.status(503).json({
            success: false,
            data: null,
            error: {
              code: 'PAYMENT_QR_SERVICE_UNAVAILABLE',
              message: 'មុខងារបង្កើត QR មិនទាន់ដំណើរការទេ។ សូមទាក់ទងម្ចាស់ផ្ទះ។'
            }
          });
        }

        try {
          const tenant = await findTelegramUnpaidInvoices(
            pool,
            parsed.telegramUserId
          );
          if (!parsed.argument) {
            return res.status(200).json({
              success: true,
              data: {
                telegramUserId: parsed.telegramUserId,
                tenantId: tenant.tenantId,
                invoices: tenant.invoices,
                replyText: formatTelegramPayableInvoices(
                  tenant.invoices
                ),
                parseMode: 'HTML',
                replyMarkup: telegramPayableInvoiceKeyboard(
                  tenant.invoices
                )
              },
              error: null
            });
          }

          const invoice = tenant.invoices.find((item) =>
            item.invoiceNumber === parsed.argument ||
            String(item.id) === parsed.argument
          );
          if (!invoice) {
            return res.status(404).json({
              success: false,
              data: null,
              error: {
                code: 'INVOICE_NOT_AVAILABLE',
                message: 'មិនអាចរកឃើញវិក្កយបត្រនេះទេ ឬវិក្កយបត្រត្រូវបានបង់រួចហើយ។'
              }
            });
          }

          if (!invoice.currency) {
            return res.status(400).json({
              success: false,
              data: null,
              error: {
                code: 'INVOICE_CURRENCY_REQUIRED',
                message: 'វិក្កយបត្រនេះមិនទាន់កំណត់រូបិយប័ណ្ណទេ។ សូមម្ចាស់ផ្ទះកំណត់ជា USD ឬ KHR ជាមុន។'
              }
            });
          }

          const payments = await findTelegramPayments(
            pool,
            parsed.telegramUserId
          );
          const existingQr = payments.payments.find((payment) =>
            payment.invoiceId === invoice.id &&
            payment.status === 'pending' &&
            payment.qrImage &&
            (!payment.qrExpiresAt ||
              new Date(payment.qrExpiresAt).getTime() > Date.now())
          );
          if (existingQr) {
            return res.status(200).json({
              success: true,
              data: {
                telegramUserId: parsed.telegramUserId,
                tenantId: tenant.tenantId,
                replyText: formatTelegramPayQrCaption({
                  invoice,
                  payment: existingQr
                }),
                parseMode: 'HTML',
                photoData: existingQr.qrImage
              },
              error: null
            });
          }

          const payment = await createTelegramPaymentQr({
            tenantId: tenant.tenantId,
            ownerId: tenant.ownerId,
            invoice,
            paymentRepository,
            abaPayWayClient
          });

          return res.status(201).json({
            success: true,
            data: {
              telegramUserId: parsed.telegramUserId,
              tenantId: tenant.tenantId,
              payment,
              replyText: formatTelegramPayQrCaption({
                invoice,
                payment
              }),
              parseMode: 'HTML',
              photoData: payment.qrImage
            },
            error: null
          });
        } catch (error) {
          const code = error.code || 'PAYMENT_QR_ERROR';
          const message =
            code === 'UNLINKED_TELEGRAM_ACCOUNT'
              ? 'Telegram account មិនទាន់បានភ្ជាប់ទេ។'
              : code === 'DUPLICATE_PAYMENT'
                ? 'ការទូទាត់នេះកំពុងដំណើរការ ឬ QR ចាស់នៅមានសុពលភាព។ សូមចុច “ការបង់ប្រាក់” ដើម្បីពិនិត្យ។'
                : code === 'INVOICE_ALREADY_PAID'
                  ? 'វិក្កយបត្រនេះបានបង់រួចហើយ។'
                  : code === 'PAYWAY_CONFIGURATION_ERROR'
                    ? 'មិនអាចបង្កើត QR បានទេ ព្រោះការកំណត់ ABA PayWay មិនទាន់រួចរាល់។ សូមទាក់ទងម្ចាស់ផ្ទះ។'
                    : 'មិនអាចបង្កើត QR បានទេ។ សូមសាកល្បងម្ដងទៀត ឬទាក់ទងម្ចាស់ផ្ទះ។';

          if (
            ![
              'UNLINKED_TELEGRAM_ACCOUNT',
              'DUPLICATE_PAYMENT',
              'INVOICE_ALREADY_PAID',
              'INVOICE_CURRENCY_REQUIRED',
              'PAYWAY_CONFIGURATION_ERROR'
            ].includes(code)
          ) {
            logger?.error('telegram_payment_qr_failed', {
              requestId: req.requestId,
              code
            });
          }

          return res.status(
            code === 'UNLINKED_TELEGRAM_ACCOUNT' ? 403 : 400
          ).json({
            success: false,
            data: null,
            error: {
              code,
              message
            }
          });
        }
      }

      if (parsed.command === 'payments') {
        if (!pool) {
          return res.status(503).json({
            success: false,
            data: null,
            error: {
              code: 'PAYMENTS_SERVICE_UNAVAILABLE',
              message: 'Payments service is unavailable'
            }
          });
        }
        try {
          const payments = await findTelegramPayments(
            pool,
            parsed.telegramUserId
          );
          const currentQr = payments.payments.find((payment) =>
            payment.status === 'pending' &&
            payment.qrImage &&
            (!payment.qrExpiresAt ||
              new Date(payment.qrExpiresAt).getTime() > Date.now())
          );
          return res.status(200).json({
            success: true,
            data: {
              telegramUserId: parsed.telegramUserId,
              tenantId: payments.tenantId,
              payments: payments.payments,
              replyText: formatTelegramPaymentsDetail(payments),
              parseMode: 'HTML',
              photoData: currentQr?.qrImage || null
            },
            error: null
          });
        } catch (error) {
          const code =
            error instanceof TelegramPaymentsError
              ? error.code
              : 'PAYMENTS_SERVICE_ERROR';
          return res.status(
            code === 'UNLINKED_TELEGRAM_ACCOUNT'
              ? 403
              : 404
          ).json({
            success: false,
            data: null,
            error: {
              code,
              message:
                code === 'UNLINKED_TELEGRAM_ACCOUNT'
                  ? 'Telegram account is not linked.'
                  : 'Unable to retrieve payments.'
            }
          });
        }
      }

      if (parsed.command === 'bills') {
        if (!pool) {
          return res.status(503).json({
            success: false,
            data: null,
            error: {
              code: 'BILLS_SERVICE_UNAVAILABLE',
              message: 'Bills service is unavailable'
            }
          });
        }

        try {
          const bills = await findTelegramInvoices(
            pool,
            parsed.telegramUserId
          );
          return res.status(200).json({
            success: true,
            data: {
              telegramUserId: parsed.telegramUserId,
              tenantId: bills.tenantId,
              invoices: bills.invoices,
              replyText: formatTelegramBillsDetail(bills),
              parseMode: 'HTML'
            },
            error: null
          });
        } catch (error) {
          const code =
            error instanceof TelegramBillsError
              ? error.code
              : 'BILLS_SERVICE_ERROR';
          const message =
            code === 'UNLINKED_TELEGRAM_ACCOUNT'
              ? 'Telegram account is not linked.'
              : 'Unable to retrieve invoices.';

          return res.status(
            code === 'UNLINKED_TELEGRAM_ACCOUNT'
              ? 403
              : 404
          ).json({
            success: false,
            data: null,
            error: {
              code,
              message
            }
          });
        }
      }

      if (
        parsed.command === null &&
        typeof parsed.text === 'string' &&
        parsed.text.trim() &&
        !parsed.text.trim().startsWith('/')
      ) {
        if (!chatMessageRepository) {
          return res.status(503).json({
            success: false,
            data: null,
            error: {
              code: 'TELEGRAM_CHAT_UNAVAILABLE',
              message: 'មុខងារជជែកមិនទាន់ដំណើរការទេ។'
            }
          });
        }

        try {
          const created = await chatMessageRepository.createTenantMessage(
            parsed.telegramUserId,
            parsed.text,
            'telegram'
          );
          if (!created) {
            return res.status(403).json({
              success: false,
              data: null,
              error: {
                code: 'UNLINKED_TELEGRAM_ACCOUNT',
                message: 'សូមភ្ជាប់គណនីអ្នកជួលជាមុនសិន។'
              }
            });
          }
          return res.status(201).json({
            success: true,
            data: {
              telegramUserId: parsed.telegramUserId,
              tenantId: created.tenantId,
              message: created.message,
              replyText: 'បានផ្ញើសារទៅម្ចាស់ផ្ទះរួចរាល់។'
            },
            error: null
          });
        } catch (error) {
          if (
            error.code === 'INVALID_CHAT_MESSAGE' ||
            error.code === 'INVALID_CHAT_CHANNEL'
          ) {
            return res.status(400).json({
              success: false,
              data: null,
              error: {
                code: error.code,
                message: 'សារត្រូវមានចន្លោះពី 1 ដល់ 4000 តួអក្សរ។'
              }
            });
          }
          return next(error);
        }
      }

      return res.status(200).json({
        success: true,
        data: {
          telegramUserId: parsed.telegramUserId,
          replyText: 'សូមជ្រើសរើសមុខងារពីប៊ូតុងខាងក្រោម។',
          replyMarkup: defaultReplyKeyboard()
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
