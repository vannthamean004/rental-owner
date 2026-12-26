import { Router } from 'express';

const bankFieldLimits = {
  bankName: 80,
  bankAccountName: 120,
  bankAccountNumber: 50
};
const maxInvoiceImageBytes = 48_000;
const maxInvoiceImageDataUrlLength = 65_000;

function validateBankDetails(body) {
  const details = {};
  for (const [field, maxLength] of Object.entries(bankFieldLimits)) {
    const value = body[field] ?? '';
    if (typeof value !== 'string' || value.trim().length > maxLength) {
      return null;
    }
    details[field] = value.trim() || null;
  }

  const bankCurrency =
    typeof body.bankCurrency === 'string'
      ? body.bankCurrency.trim().toUpperCase()
      : 'USD';
  if (!['USD', 'KHR'].includes(bankCurrency)) {
    return null;
  }

  details.bankCurrency = bankCurrency;
  return details;
}

function publicBankDetails(owner) {
  return {
    bankName: owner.bankName || '',
    bankAccountName: owner.bankAccountName || '',
    bankAccountNumber: owner.bankAccountNumber || '',
    bankCurrency: owner.bankCurrency || 'USD'
  };
}

function validateExchangeRate(body) {
  const value = body.exchangeRateKhrPerUsd;
  if (value === null || value === '') {
    return { valid: true, value: null };
  }
  const rate = typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : value;
  if (
    typeof rate !== 'string' ||
    !/^\d{1,8}(?:\.\d{1,4})?$/.test(rate) ||
    Number(rate) <= 0
  ) {
    return { valid: false, value: null };
  }
  return { valid: true, value: rate };
}

function publicExchangeRate(owner) {
  return {
    exchangeRateKhrPerUsd: owner.exchangeRateKhrPerUsd ?? null
  };
}

function validateImageDataUrl(value) {
  if (value === null) {
    return { valid: true, dataUrl: null };
  }
  if (
    typeof value !== 'string' ||
    value.length > maxInvoiceImageDataUrlLength
  ) {
    return { valid: false, dataUrl: null };
  }

  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/
    .exec(value);
  if (!match) {
    return { valid: false, signatureDataUrl: null };
  }

  const image = Buffer.from(match[2], 'base64');
  if (
    image.length === 0 ||
    image.length > maxInvoiceImageBytes ||
    image.toString('base64') !== match[2]
  ) {
    return { valid: false, signatureDataUrl: null };
  }

  const hasPngHeader = image.length >= 8 &&
    image.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );
  const hasJpegHeader = image.length >= 3 &&
    image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff;
  const hasWebpHeader = image.length >= 12 &&
    image.toString('ascii', 0, 4) === 'RIFF' &&
    image.toString('ascii', 8, 12) === 'WEBP';
  const validImage = (
    match[1] === 'image/png' && hasPngHeader
  ) || (
    match[1] === 'image/jpeg' && hasJpegHeader
  ) || (
    match[1] === 'image/webp' && hasWebpHeader
  );

  return validImage
    ? { valid: true, dataUrl: value }
    : { valid: false, dataUrl: null };
}

function publicSignature(owner) {
  return {
    signatureDataUrl: owner.signatureDataUrl || ''
  };
}

export function createOwnerAccountRouter({ ownerRepository }) {
  if (!ownerRepository) {
    throw new Error('Owner repository is required');
  }

  const router = Router();

  router.patch('/bank-details', async (req, res, next) => {
    const details = validateBankDetails(req.body || {});
    if (!details) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Bank details are invalid'
        }
      });
    }

    try {
      const owner = await ownerRepository.updateBankDetails(
        req.ownerId,
        details
      );
      if (!owner) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Owner account not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: {
          owner: publicBankDetails(owner)
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/exchange-rate', async (req, res, next) => {
    const exchangeRate = validateExchangeRate(req.body || {});
    if (!exchangeRate.valid) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Exchange rate must be a positive number with up to 4 decimal places'
        }
      });
    }

    try {
      const owner = await ownerRepository.updateExchangeRate(
        req.ownerId,
        exchangeRate.value
      );
      if (!owner) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Owner account not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: {
          owner: publicExchangeRate(owner)
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/signature', async (req, res, next) => {
    const parsedSignature = validateImageDataUrl(
      req.body?.signatureDataUrl
    );
    if (!parsedSignature.valid) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Signature must be a supported image under 48 KB'
        }
      });
    }

    try {
      const owner = await ownerRepository.updateSignatureDataUrl(
        req.ownerId,
        parsedSignature.dataUrl
      );
      if (!owner) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Owner account not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: {
          owner: publicSignature(owner)
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/invoice-images', async (req, res, next) => {
    const parsedSignature = validateImageDataUrl(
      req.body?.signatureDataUrl
    );
    const parsedPaymentQr = validateImageDataUrl(
      req.body?.paymentQrDataUrl
    );
    if (!parsedSignature.valid || !parsedPaymentQr.valid) {
      return res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invoice images must be supported raster images under 48 KB'
        }
      });
    }

    try {
      const owner = await ownerRepository.updateInvoiceImages(
        req.ownerId,
        parsedSignature.dataUrl,
        parsedPaymentQr.dataUrl
      );
      if (!owner) {
        return res.status(404).json({
          success: false,
          data: null,
          error: {
            code: 'NOT_FOUND',
            message: 'Owner account not found'
          }
        });
      }

      res.status(200).json({
        success: true,
        data: {
          owner: {
            signatureDataUrl: owner.signatureDataUrl || '',
            paymentQrDataUrl: owner.paymentQrDataUrl || ''
          }
        },
        error: null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
