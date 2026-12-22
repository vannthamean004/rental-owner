import { Router } from 'express';

const bankFieldLimits = {
  bankName: 80,
  bankAccountName: 120,
  bankAccountNumber: 50
};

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

  return router;
}
