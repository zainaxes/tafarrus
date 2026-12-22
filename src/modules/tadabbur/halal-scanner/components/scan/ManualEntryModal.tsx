/**
 * Taffarus Tadabbur — Manual Barcode & Local-Product Ingredients Paste / OCR Modal
 */

import React, { useEffect, useRef, useState } from 'react';
import { Camera, FileText, Hash, X } from 'lucide-react';
import { decodeBarcodeFromImageFile } from '../../camera/useBarcodeScanner';
import type { ScannerLang } from '../../types/scanner.types';
import { isRtlScannerLang, scannerLabel } from '../../utils/scannerI18n';

export interface ManualEntryModalProps {
  isOpen: boolean;
  initialBarcode?: string;
  initialTab?: 'barcode' | 'ingredients';
  bannerMessage?: string;
  ocrRunning: boolean;
  ocrProgress: number;
  ocrError: string | null;
  lang?: ScannerLang;
  onClose: () => void;
  onSubmitBarcode: (barcode: string) => void;
  onSubmitIngredients: (payload: {
    barcode?: string;
    productName?: string;
    brand?: string;
    ingredientsText: string;
    source: 'ocr_label' | 'manual_entry';
  }) => void;
  onRunOcrFile: (file: File) => Promise<string | null>;
}

export const ManualEntryModal: React.FC<ManualEntryModalProps> = ({
  isOpen,
  initialBarcode = '',
  initialTab = 'barcode',
  bannerMessage,
  ocrRunning,
  ocrProgress,
  ocrError,
  lang = 'en',
  onClose,
  onSubmitBarcode,
  onSubmitIngredients,
  onRunOcrFile,
}) => {
  const [tab, setTab] = useState<'barcode' | 'ingredients'>(initialTab);
  const [barcode, setBarcode] = useState(initialBarcode);
  const [brand, setBrand] = useState('');
  const [productName, setProductName] = useState('');
  const [ingredientsText, setIngredientsText] = useState('');
  const [usedOcr, setUsedOcr] = useState(false);
  const [barcodePhotoScanning, setBarcodePhotoScanning] = useState(false);
  const [barcodePhotoError, setBarcodePhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setBarcode(initialBarcode);
      setBarcodePhotoError(null);
      if (initialTab === 'barcode') {
        setUsedOcr(false);
      }
    }
  }, [isOpen, initialTab, initialBarcode]);

  if (!isOpen) return null;

  const isRtl = isRtlScannerLang(lang);
  const textDir = isRtl ? 'rtl' : 'ltr';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await onRunOcrFile(file);
    if (text) {
      setIngredientsText(text);
      setUsedOcr(true);
    }
    e.target.value = '';
  };

  const handleBarcodePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBarcodePhotoScanning(true);
    setBarcodePhotoError(null);
    try {
      const detected = await decodeBarcodeFromImageFile(file);
      if (detected) {
        setBarcode(detected);
        onSubmitBarcode(detected);
      } else {
        setBarcodePhotoError(
          scannerLabel(
            lang,
            'No barcode found in photo',
            'تصویر میں واضح بارکوڈ نہیں ملا',
            'لم يُعثر على باركود واضح'
          )
        );
      }
    } finally {
      setBarcodePhotoScanning(false);
    }
  };

  return (
    <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label="Manual Entry">
      <div className="hs-modal-card">
        <div className="hs-modal-header">
          <h3 className="hs-modal-title" dir={textDir} lang={lang}>
            {scannerLabel(lang, 'Manual barcode or ingredients', 'دستی بارکوڈ یا اجزاء', 'إدخال الباركود أو المكونات')}
          </h3>
          <button
            type="button"
            className="hs-icon-btn hs-tap-target"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {bannerMessage && (
          <div className="hs-inline-notice" dir={textDir} lang={lang}>
            {bannerMessage}
          </div>
        )}

        <div className="hs-segmented" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'barcode'}
            className={`hs-seg-btn ${tab === 'barcode' ? 'is-active' : ''}`}
            onClick={() => setTab('barcode')}
          >
            <Hash size={14} aria-hidden="true" />
            <span>{scannerLabel(lang, 'Barcode', 'بارکوڈ نمبر', 'باركود')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ingredients'}
            className={`hs-seg-btn ${tab === 'ingredients' ? 'is-active' : ''}`}
            onClick={() => setTab('ingredients')}
          >
            <FileText size={14} aria-hidden="true" />
            <span>{scannerLabel(lang, 'Ingredients / OCR', 'اجزاء / کیمرہ OCR', 'المكونات / OCR')}</span>
          </button>
        </div>

        {tab === 'barcode' ? (
          <form
            className="hs-form"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = barcode.replace(/\s+/g, '').trim();
              if (!clean) return;
              onSubmitBarcode(clean);
            }}
          >
            <div className="hs-ocr-bar">
              <input
                ref={barcodeFileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hs-sr-only"
                onChange={(e) => void handleBarcodePhotoChange(e)}
              />
              <button
                type="button"
                className="hs-btn-outline hs-tap-target"
                disabled={barcodePhotoScanning}
                onClick={() => barcodeFileInputRef.current?.click()}
              >
                <Camera size={16} aria-hidden="true" />
                <span>
                  {barcodePhotoScanning
                    ? scannerLabel(lang, 'Reading barcode photo…', 'بارکوڈ پڑھا جا رہا ہے…', 'جاري قراءة الباركود…')
                    : scannerLabel(lang, 'Scan barcode from photo', 'تصویر سے بارکوڈ اسکین کریں', 'مسح الباركود من صورة')}
                </span>
              </button>
              {barcodePhotoError && <p className="hs-error-text">{barcodePhotoError}</p>}
            </div>

            <label className="hs-field-label" htmlFor="hs-barcode-input" dir={textDir} lang={lang}>
              {scannerLabel(lang, 'EAN-13 / UPC barcode', 'EAN-13 / UPC بارکوڈ', 'باركود EAN-13 / UPC')}
            </label>
            <input
              id="hs-barcode-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              dir="ltr"
              className="hs-input hs-mono"
              placeholder="e.g. 7290000123456 or 5449000000996"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              autoFocus
            />
            <button
              type="submit"
              className="hs-btn-primary hs-tap-target"
              disabled={!barcode.trim()}
            >
              {scannerLabel(lang, 'Check barcode', 'بارکوڈ چیک کریں', 'فحص الباركود')}
            </button>
          </form>
        ) : (
          <form
            className="hs-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!ingredientsText.trim() && !brand.trim()) return;
              onSubmitIngredients({
                barcode: barcode.trim() || undefined,
                brand: brand.trim() || undefined,
                productName: productName.trim() || undefined,
                ingredientsText: ingredientsText.trim(),
                source: usedOcr ? 'ocr_label' : 'manual_entry',
              });
            }}
          >
            <div className="hs-ocr-bar">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hs-sr-only"
                onChange={(e) => void handleFileChange(e)}
              />
              <button
                type="button"
                className="hs-btn-outline hs-tap-target"
                disabled={ocrRunning}
                onClick={() => fileInputRef.current?.click()}
              >
                <Camera size={16} aria-hidden="true" />
                <span>
                  {ocrRunning
                    ? `Reading label (${ocrProgress}%)…`
                    : scannerLabel(lang, 'Scan label photo (OCR)', 'لیبل سے اجزاء پڑھیں (OCR)', 'مسح صورة الملصق (OCR)')}
                </span>
              </button>
              {ocrError && <p className="hs-error-text">{ocrError}</p>}
            </div>

            <div className="hs-two-col">
              <div>
                <label className="hs-field-label" htmlFor="hs-brand-input" dir={textDir} lang={lang}>
                  {scannerLabel(lang, 'Brand (optional)', 'برانڈ (اختیاری)', 'العلامة (اختياري)')}
                </label>
                <input
                  id="hs-brand-input"
                  type="text"
                  autoComplete="off"
                  className="hs-input"
                  placeholder="e.g. Lays, Nestle, Kolson"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                />
              </div>
              <div>
                <label className="hs-field-label" htmlFor="hs-product-input" dir={textDir} lang={lang}>
                  {scannerLabel(lang, 'Product name', 'پروڈکٹ نام (اختیاری)', 'اسم المنتج')}
                </label>
                <input
                  id="hs-product-input"
                  type="text"
                  autoComplete="off"
                  className="hs-input"
                  placeholder="e.g. Chocolate Biscuits"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                />
              </div>
            </div>

            <label className="hs-field-label" htmlFor="hs-ingredients-input" dir={textDir} lang={lang}>
              {scannerLabel(lang, 'Ingredients list', 'اجزاء کی فہرست', 'قائمة المكونات')}
            </label>
            <textarea
              id="hs-ingredients-input"
              rows={4}
              dir="ltr"
              className="hs-textarea"
              placeholder="Sugar, wheat flour, emulsifier (E471), carmine (E120), gelatin…"
              value={ingredientsText}
              onChange={(e) => setIngredientsText(e.target.value)}
            />

            <button
              type="submit"
              className="hs-btn-primary hs-tap-target"
              disabled={!ingredientsText.trim() && !brand.trim()}
            >
              {scannerLabel(lang, 'Analyze ingredients', 'فقہ حنفی و بائیکاٹ چیک', 'تحليل المكونات')}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
