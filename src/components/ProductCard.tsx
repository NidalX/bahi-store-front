import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Shirt, ShoppingBag } from 'lucide-react';
import type { Product, SizeKey } from '../types/store';
import { SIZES } from '../types/store';
import { formatDzd, getFirstAvailableSize, getTotalProductStock } from '../utils/delivery';

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product, size: SizeKey, quantity: number, color?: string) => void;
}

export function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const [selectedSize, setSelectedSize] = useState<SizeKey>(() => getFirstAvailableSize(product));
  const availableColors = useMemo(
    () => (product.colors || []).map((c) => c.trim()).filter(Boolean),
    [product.colors]
  );
  const [selectedColor, setSelectedColor] = useState<string>(() => availableColors[0] || '');
  const [quantity, setQuantity] = useState<number>(1);
  const [imgError, setImgError] = useState<boolean>(false);

  useEffect(() => {
    if (availableColors.length === 0) {
      setSelectedColor('');
    } else if (!availableColors.includes(selectedColor)) {
      setSelectedColor(availableColors[0]);
    }
  }, [availableColors, selectedColor]);

  const totalStock = getTotalProductStock(product);
  const sizeStock = product.stock?.[selectedSize] ?? 0;

  const handleSizeChange = (size: SizeKey) => {
    setSelectedSize(size);
    const maxForSize = product.stock?.[size] ?? 0;
    if (maxForSize <= 0) {
      setQuantity(1);
    } else if (quantity > maxForSize) {
      setQuantity(maxForSize);
    }
  };

  const handleDecrement = () => {
    setQuantity((prev) => Math.max(1, prev - 1));
  };

  const handleIncrement = () => {
    setQuantity((prev) => Math.min(Math.max(1, sizeStock), prev + 1));
  };

  const handleAdd = () => {
    if (sizeStock <= 0) return;
    onAddToCart(
      product,
      selectedSize,
      Math.min(quantity, sizeStock),
      selectedColor || undefined
    );
    setQuantity(1);
  };

  return (
    <article className="group flex flex-col bg-white border border-black/8 rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/5">
      <div className="relative aspect-[4/3] w-full bg-[#ECECE8] overflow-hidden">
        {!imgError && product.image ? (
          <img
            src={product.image}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#ECECE8] to-[#DFDFD9] text-[#5C5E64] p-6 text-center">
            <Shirt className="h-10 w-10 stroke-[1.5]" />
            <span className="text-sm font-medium text-[#141518]">{product.name}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 sm:p-5 gap-3.5 sm:gap-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs text-[#64676E]">
            <span className="tabular-nums">
              {totalStock > 0 ? `متوفر ${totalStock} قطعة` : 'نفذت الكمية'}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 className="text-sm sm:text-base font-semibold text-[#141518] leading-snug">
              {product.name}
            </h3>
            <span className="font-mono-num text-sm sm:text-base font-semibold text-[#141518] whitespace-nowrap shrink-0">
              {formatDzd(product.price)}
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#5C5E64] leading-relaxed line-clamp-2">
            {product.description}
          </p>
        </div>

        <div className="space-y-3 pt-2 border-t border-black/6">
          {availableColors.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#4A4C52]">الألوان المتوفرة:</span>
                {selectedColor && (
                  <span className="text-xs font-semibold text-[#141518]">{selectedColor}</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`ألوان ${product.name}`}>
                {availableColors.map((color) => {
                  const isColorSelected = selectedColor === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      className={`touch-manipulation min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        isColorSelected
                          ? 'border-[#141518] bg-[#141518] text-white'
                          : 'border-black/12 bg-[#FAF9F7] text-[#141518] hover:border-black/30'
                      }`}
                    >
                      {color}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#4A4C52]">المقاس:</span>
            <span className="text-[11px] sm:text-xs text-[#64676E] tabular-nums">
              {sizeStock > 0 ? `المتبقي لمقاس ${selectedSize}: ${sizeStock}` : `مقاس ${selectedSize} غير متوفر`}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1.5 sm:gap-2" role="radiogroup" aria-label={`مقاسات ${product.name}`}>
            {SIZES.map((size) => {
              const available = product.stock?.[size] ?? 0;
              const isSelected = selectedSize === size;
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => handleSizeChange(size)}
                  disabled={available === 0}
                  className={`touch-manipulation min-h-[38px] sm:min-h-[40px] rounded-lg border text-[11px] sm:text-xs font-semibold font-display transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B48A5A] ${
                    available === 0
                      ? 'border-black/6 bg-[#F4F4F1] text-[#A0A3AA] line-through cursor-not-allowed'
                      : isSelected
                        ? 'border-[#141518] bg-[#141518] text-white'
                        : 'border-black/12 bg-white text-[#141518] hover:border-black/30'
                  }`}
                >
                  {size}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <div className="flex items-center border border-black/12 rounded-lg bg-[#F8F8F6] h-[44px] shrink-0">
              <button
                type="button"
                onClick={handleDecrement}
                disabled={sizeStock === 0 || quantity <= 1}
                aria-label="إنقاص الكمية"
                className="touch-manipulation flex h-full w-9 sm:w-10 items-center justify-center text-[#141518] hover:bg-black/5 disabled:opacity-40 rounded-r-lg transition-colors"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-7 sm:w-8 text-center text-sm font-semibold tabular-nums">
                {sizeStock === 0 ? 0 : quantity}
              </span>
              <button
                type="button"
                onClick={handleIncrement}
                disabled={sizeStock === 0 || quantity >= sizeStock}
                aria-label="زيادة الكمية"
                className="touch-manipulation flex h-full w-9 sm:w-10 items-center justify-center text-[#141518] hover:bg-black/5 disabled:opacity-40 rounded-l-lg transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAdd}
              disabled={sizeStock === 0}
              className="touch-manipulation flex-1 min-w-0 min-h-[44px] inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg bg-[#141518] px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#272930] disabled:bg-[#D4D5D9] disabled:text-[#787B82] disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B48A5A]"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span>{sizeStock === 0 ? 'نفذت الكمية' : 'أضف إلى السلة'}</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
