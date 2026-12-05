import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Share2,
  ShoppingBag,
} from 'lucide-react';
import { CartChoiceModal } from '../components/CartChoiceModal';
import { CheckoutDrawer } from '../components/CheckoutDrawer';
import { ProductCard } from '../components/ProductCard';
import { buildInitialStoreData } from '../data/initialStore';
import {
  createOrderInFirestore,
  fetchDeliveryConfigFromFirestore,
  fetchPublicCatalogFromFirestore,
  type PublicStoreSnapshot,
} from '../services/firebaseStore';
import type {
  CartItem,
  DeliveryOffice,
  DeliveryType,
  MunicipalityOverride,
  Order,
  OrderItem,
  Product,
  SizeKey,
  SocialChannel,
  SocialPlatform,
  WilayaData,
} from '../types/store';
import { SIZES } from '../types/store';
import { resolveDeliveryFee } from '../utils/delivery';

interface PublicStoreState {
  products: Product[];
  offices: DeliveryOffice[];
  wilayas: WilayaData[];
  municipalityOverrides: MunicipalityOverride[];
  socials: SocialChannel[];
}

function renderSocialIcon(platform: SocialPlatform) {
  switch (platform) {
    case 'instagram':
      return <Instagram className="h-4 w-4 shrink-0" />;
    case 'whatsapp':
      return <MessageCircle className="h-4 w-4 shrink-0" />;
    case 'phone':
      return <Phone className="h-4 w-4 shrink-0" />;
    case 'telegram':
      return <Send className="h-4 w-4 shrink-0" />;
    case 'email':
      return <Mail className="h-4 w-4 shrink-0" />;
    case 'address':
      return <MapPin className="h-4 w-4 shrink-0" />;
    default:
      return <Share2 className="h-4 w-4 shrink-0" />;
  }
}

const DELIVERY_CACHE_KEY = 'bahi_boutique_delivery_v1';
const SOCIALS_CACHE_KEY = 'bahi_boutique_socials_v1';
const PRODUCTS_CACHE_KEY = 'bahi_boutique_products_v1';
const CACHE_TTL_MS = 10 * 60 * 1000;

function readCachedWithTtl<T>(key: string): { data: T; fresh: boolean } | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: T };
    if (!parsed || parsed.data === undefined) return null;
    const age = Date.now() - Number(parsed.savedAt || 0);
    return { data: parsed.data, fresh: age >= 0 && age < CACHE_TTL_MS };
  } catch {
    return null;
  }
}

export function StorefrontApp() {
  const initial = useMemo(() => buildInitialStoreData(), []);
  const [fallbackStore, setFallbackStore] = useState<PublicStoreState>({
    products: initial.products,
    offices: initial.offices,
    wilayas: initial.wilayas,
    municipalityOverrides: initial.municipalityOverrides,
    socials: initial.socials,
  });
  const [firestoreSnap, setFirestoreSnap] = useState<Partial<PublicStoreSnapshot>>(() => {
    const next: Partial<PublicStoreSnapshot> = {};
    try {
      const cachedProds = localStorage.getItem(PRODUCTS_CACHE_KEY);
      if (cachedProds) {
        const parsed = JSON.parse(cachedProds) as Product[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          next.products = parsed;
        }
      }
      const cachedSocials = readCachedWithTtl<SocialChannel[]>(SOCIALS_CACHE_KEY);
      if (cachedSocials && Array.isArray(cachedSocials.data) && cachedSocials.data.length > 0) {
        next.socials = cachedSocials.data;
      }
      const cachedDelivery = readCachedWithTtl<{
        offices: DeliveryOffice[];
        wilayas: WilayaData[];
        municipalityOverrides: MunicipalityOverride[];
      }>(DELIVERY_CACHE_KEY);
      if (cachedDelivery?.data) {
        if (cachedDelivery.data.offices?.length) next.offices = cachedDelivery.data.offices;
        if (cachedDelivery.data.wilayas?.length) next.wilayas = cachedDelivery.data.wilayas;
        if (cachedDelivery.data.municipalityOverrides) {
          next.municipalityOverrides = cachedDelivery.data.municipalityOverrides;
        }
      }
    } catch {
      // Ignore cache read error
    }
    return next;
  });
  const [loading, setLoading] = useState<boolean>(() => {
    try {
      const cached = localStorage.getItem(PRODUCTS_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as Product[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return false;
        }
      }
    } catch {
      // Ignore cache read error
    }
    return true;
  });
  const [selectedSizeFilter, setSelectedSizeFilter] = useState<SizeKey | 'الكل'>('الكل');

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('bahi_boutique_cart');
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [justAdded, setJustAdded] = useState<{
    product: Product;
    size: SizeKey;
    color?: string;
    quantity: number;
  } | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerInitialView, setDrawerInitialView] = useState<'cart' | 'checkout'>('cart');

  // Lightweight single-shot catalog fetch on homepage load (avoids 6 real-time onSnapshot listeners & 69-wilaya reads)
  useEffect(() => {
    let active = true;

    const persistProductsCache = (list: Product[]) => {
      try {
        localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(list));
      } catch {
        // Ignore storage quota errors if images are large
      }
    };

    const cachedSocials = readCachedWithTtl<SocialChannel[]>(SOCIALS_CACHE_KEY);
    const shouldFetchSocials = !cachedSocials || !cachedSocials.fresh;

    const fallbackTimer = window.setTimeout(() => {
      if (active) setLoading(false);
    }, 3500);

    fetchPublicCatalogFromFirestore(shouldFetchSocials)
      .then(({ products, socials }) => {
        if (!active) return;
        setFirestoreSnap((prev) => ({
          ...prev,
          ...(products.length > 0 ? { products } : {}),
          ...(socials && socials.length > 0 ? { socials } : {}),
        }));
        if (products.length > 0) {
          persistProductsCache(products);
        }
        if (socials && socials.length > 0) {
          try {
            localStorage.setItem(
              SOCIALS_CACHE_KEY,
              JSON.stringify({ savedAt: Date.now(), data: socials })
            );
          } catch {
            // Ignore storage quota errors
          }
        }
        window.clearTimeout(fallbackTimer);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          window.clearTimeout(fallbackTimer);
          setLoading(false);
        }
      });

    fetch('/api/store')
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        return res.ok && ct.includes('application/json') ? res.json() : null;
      })
      .then((data: PublicStoreState | null) => {
        if (active && data && Array.isArray(data.products)) {
          setFallbackStore({
            products: data.products,
            offices: data.offices,
            wilayas: data.wilayas,
            municipalityOverrides: data.municipalityOverrides || [],
            socials: data.socials,
          });
        }
      })
      .catch(() => {
        // Fallback already initialized
      });

    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
    };
  }, []);

  // Lazily sync delivery rates/wilayas from Firestore only when user opens Cart/Checkout (cached 10 min)
  useEffect(() => {
    if (!drawerOpen) return;
    const cachedDelivery = readCachedWithTtl<{
      offices: DeliveryOffice[];
      wilayas: WilayaData[];
      municipalityOverrides: MunicipalityOverride[];
    }>(DELIVERY_CACHE_KEY);
    if (cachedDelivery?.fresh) return;

    let active = true;
    fetchDeliveryConfigFromFirestore()
      .then((delivery) => {
        if (!active) return;
        setFirestoreSnap((prev) => ({
          ...prev,
          ...(delivery.offices.length > 0 ? { offices: delivery.offices } : {}),
          ...(delivery.wilayas.length > 0 ? { wilayas: delivery.wilayas } : {}),
          municipalityOverrides: delivery.municipalityOverrides,
        }));
        try {
          localStorage.setItem(
            DELIVERY_CACHE_KEY,
            JSON.stringify({ savedAt: Date.now(), data: delivery })
          );
        } catch {
          // Ignore storage quota errors
        }
      })
      .catch(() => {
        // Bundled 69-wilaya data & fallback remain available immediately
      });

    return () => {
      active = false;
    };
  }, [drawerOpen]);

  // Lock background page scroll on mobile while modal/drawer is open
  useEffect(() => {
    if (!drawerOpen && !justAdded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen, justAdded]);

  const store: PublicStoreState = useMemo(() => {
    return {
      products:
        (firestoreSnap.products?.length ?? 0) > 0
          ? firestoreSnap.products!
          : fallbackStore.products,
      offices:
        (firestoreSnap.offices?.length ?? 0) > 0
          ? firestoreSnap.offices!
          : fallbackStore.offices,
      wilayas:
        (firestoreSnap.wilayas?.length ?? 0) > 0
          ? firestoreSnap.wilayas!
          : fallbackStore.wilayas,
      municipalityOverrides:
        firestoreSnap.municipalityOverrides !== undefined
          ? firestoreSnap.municipalityOverrides
          : fallbackStore.municipalityOverrides,
      socials:
        (firestoreSnap.socials?.length ?? 0) > 0
          ? firestoreSnap.socials!
          : fallbackStore.socials,
    };
  }, [firestoreSnap, fallbackStore]);

  useEffect(() => {
    try {
      localStorage.setItem('bahi_boutique_cart', JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  const filteredProducts = useMemo(() => {
    return store.products.filter((prod) => {
      const matchSize = selectedSizeFilter === 'الكل' || (prod.stock[selectedSizeFilter] ?? 0) > 0;
      return matchSize;
    });
  }, [store.products, selectedSizeFilter]);

  const cartTotalCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartSubtotal = useMemo(() => {
    return cart.reduce((sum, item) => {
      const prod = store.products.find((p) => p.id === item.productId);
      return sum + (prod ? prod.price * item.quantity : 0);
    }, 0);
  }, [cart, store.products]);

  const handleAddToCart = (product: Product, size: SizeKey, quantity: number, color?: string) => {
    const avail = product.stock?.[size] ?? 0;
    if (avail <= 0) return;
    const cleanColor = color?.trim() || undefined;

    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (i) =>
          i.productId === product.id &&
          i.size === size &&
          (i.color || '') === (cleanColor || '')
      );
      if (existingIdx >= 0) {
        const copy = [...prev];
        const nextQty = Math.min(avail, copy[existingIdx].quantity + quantity);
        copy[existingIdx] = { ...copy[existingIdx], quantity: nextQty };
        return copy;
      }
      return [
        ...prev,
        {
          productId: product.id,
          size,
          ...(cleanColor ? { color: cleanColor } : {}),
          quantity: Math.min(avail, quantity),
        },
      ];
    });

    setJustAdded({ product, size, color: cleanColor, quantity });
  };

  const handleUpdateCartQuantity = (
    productId: string,
    size: SizeKey,
    quantity: number,
    color?: string
  ) => {
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId &&
        item.size === size &&
        (item.color || '') === (color || '')
          ? { ...item, quantity }
          : item
      )
    );
  };

  const handleRemoveCartItem = (productId: string, size: SizeKey, color?: string) => {
    setCart((prev) =>
      prev.filter(
        (item) =>
          !(
            item.productId === productId &&
            item.size === size &&
            (item.color || '') === (color || '')
          )
      )
    );
  };

  const handlePlaceOrder = async (payload: {
    customerName: string;
    customerPhone: string;
    wilayaCode: string;
    municipality: string;
    officeId: string;
    deliveryType: DeliveryType;
    addressNote: string;
  }): Promise<Order> => {
    const wilaya = store.wilayas.find((w) => w.code === payload.wilayaCode);
    const office = store.offices.find((o) => o.id === payload.officeId && o.active);
    if (!wilaya || !office) {
      throw new Error('الولاية أو مكتب التوصيل المحدد غير متاح');
    }
    const orderItems: OrderItem[] = [];
    let subtotal = 0;

    for (const item of cart) {
      const prod = store.products.find((p) => p.id === item.productId);
      if (!prod) {
        throw new Error('أحد المنتجات في السلة لم يعد متوفراً');
      }
      const avail = prod.stock?.[item.size] ?? 0;
      if (avail < item.quantity) {
        throw new Error(
          `الكمية المطلوبة من "${prod.name}" (مقاس ${item.size}) تتجاوز المخزون المتوفر (${avail})`
        );
      }
      subtotal += prod.price * item.quantity;
      orderItems.push({
        productId: prod.id,
        productName: prod.name,
        size: item.size,
        ...(item.color ? { color: item.color } : {}),
        quantity: item.quantity,
        unitPrice: prod.price,
        image: prod.image.length <= 2048 ? prod.image : '',
      });
    }

    if (orderItems.length === 0) {
      throw new Error('سلة المشتريات فارغة');
    }

    const { fee: deliveryFee } = resolveDeliveryFee({
      wilaya,
      municipality: payload.municipality,
      officeId: office.id,
      deliveryType: payload.deliveryType,
      overrides: store.municipalityOverrides,
    });

    const now = Date.now();
    const orderObj: Order = {
      id: `ord-${now}`,
      orderNumber: `BB-${String(now).slice(-5)}`,
      createdAt: new Date(now).toISOString(),
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      wilayaCode: wilaya.code,
      wilayaName: wilaya.nameAr,
      municipality: payload.municipality,
      officeId: office.id,
      officeName: office.name,
      deliveryType: payload.deliveryType,
      addressNote: payload.addressNote || '',
      items: orderItems,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      status: 'new',
    };

    let firestoreErrorMessage = '';
    try {
      const savedOrder = await createOrderInFirestore(orderObj);
      setCart([]);
      return savedOrder;
    } catch (err) {
      firestoreErrorMessage =
        err instanceof Error ? err.message : 'تعذر تسجيل الطلب في قاعدة البيانات';
    }

    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        items: cart,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(firestoreErrorMessage || 'تعذر تأكيد الطلب، يرجى المحاولة مرة أخرى');
    }

    const data = (await res.json()) as {
      order?: Order;
      store?: PublicStoreState;
      error?: string;
    };

    if (!res.ok || !data.order) {
      throw new Error(data.error || firestoreErrorMessage || 'تعذر تأكيد الطلب');
    }

    if (data.store) {
      setFallbackStore(data.store);
    }
    setCart([]);
    return data.order;
  };

  const activeSocials = useMemo(
    () => store.socials.filter((s) => s.active),
    [store.socials]
  );

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#F6F6F4] text-[#141518] overflow-x-hidden">
      <header className="sticky top-0 z-40 border-b border-black/8 bg-[#F6F6F4]/92 backdrop-blur-md">
        <div className="mx-auto max-w-[1200px] px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#top"
            className="font-display text-sm sm:text-lg font-bold tracking-tight text-[#141518] whitespace-nowrap truncate"
          >
            باهي بوتيك
            <span className="hidden sm:inline"> · BAHI BOUTIQUE</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4A4C52]">
            <a
              href="#collection"
              className="hover:text-[#141518] transition-colors whitespace-nowrap shrink-0"
            >
              التشكيلة
            </a>
            <a
              href="#contact"
              className="hover:text-[#141518] transition-colors whitespace-nowrap shrink-0"
            >
              تواصل معنا
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDrawerInitialView('cart');
                setDrawerOpen(true);
              }}
              className="touch-manipulation inline-flex items-center gap-1.5 sm:gap-2 rounded-lg bg-[#141518] px-3 sm:px-4 py-2 sm:py-2.5 text-xs font-semibold text-white hover:bg-[#272930] transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span>السلة</span>
              <span className="hidden sm:inline">· المشتريات</span>
              {cartTotalCount > 0 && (
                <span className="font-mono-num text-[#E4BE8D]">({cartTotalCount})</span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-5 sm:pt-8 pb-8 sm:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 items-stretch">
            <div className="lg:col-span-6 bg-[#141518] text-white rounded-2xl p-5 sm:p-10 lg:p-12 flex flex-col justify-between gap-6 sm:gap-8">
              <div className="space-y-4 sm:space-y-5">
                <p className="text-xs font-semibold text-[#D2A773] tracking-wide">
                  تشكيلة الرجال المعاصرة · الجزائر
                </p>
                <h1
                  className="font-bold leading-[1.2] tracking-tight text-white"
                  style={{ fontSize: 'clamp(1.6rem, 3.8vw, 3.25rem)', textWrap: 'balance' }}
                >
                  أناقة رجالية متقنة، مصممة لحضورك اليومي
                </h1>
                <p className="text-xs sm:text-base text-white/75 leading-relaxed max-w-lg">
                  قطع مختارة بعناية من باهي بوتيك بخامات فاخرة ومقاسات مضبوطة من S إلى XXL، مع توصيل سريع
                  وشامل إلى 69 ولاية وجميع البلديات.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <a
                  href="#collection"
                  className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#D2A773] px-6 py-3 text-sm font-bold text-[#141518] hover:bg-[#E0BA8A] transition-colors whitespace-nowrap"
                >
                  <span>تصفح التشكيلة</span>
                  <ArrowDownLeft className="h-4 w-4 shrink-0" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-2xl overflow-hidden bg-[#ECECE8] min-h-[230px] sm:min-h-[320px] lg:min-h-[460px]">
              <img
                src="/src/assets/images/hero_bahi_menswear_1796152829256.jpg"
                alt="تشكيلة باهي بوتيك للأزياء الرجالية العصرية"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="mt-4 sm:mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-xl bg-white border border-black/8 px-3.5 py-3 sm:px-5 sm:py-4 space-y-1">
              <p className="text-[11px] sm:text-xs text-[#64676E]">التغطية الجغرافية</p>
              <p className="text-xs sm:text-sm font-bold text-[#141518]">توصيل لـ 69 ولاية وكل البلديات</p>
            </div>
            <div className="rounded-xl bg-white border border-black/8 px-3.5 py-3 sm:px-5 sm:py-4 space-y-1">
              <p className="text-[11px] sm:text-xs text-[#64676E]">المقاسات المتوفرة</p>
              <p className="text-xs sm:text-sm font-bold text-[#141518] font-display">S · M · L · XL · XXL</p>
            </div>
            <div className="rounded-xl bg-white border border-black/8 px-3.5 py-3 sm:px-5 sm:py-4 space-y-1">
              <p className="text-[11px] sm:text-xs text-[#64676E]">طريقة الدفع</p>
              <p className="text-xs sm:text-sm font-bold text-[#141518]">الدفع عند الاستلام بأمان</p>
            </div>
            <div className="rounded-xl bg-white border border-black/8 px-3.5 py-3 sm:px-5 sm:py-4 space-y-1">
              <p className="text-[11px] sm:text-xs text-[#64676E]">شركات الشحن</p>
              <p className="text-xs sm:text-sm font-bold text-[#141518]">للمنزل أو لمكتب التوصيل</p>
            </div>
          </div>
        </section>

        <section id="collection" className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6 sm:space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6 border-b border-black/8 pb-5 sm:pb-6">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#946B3B]">تشكيلة الموسم</p>
              <h2 className="text-xl sm:text-3xl font-bold text-[#141518]">قطع الملابس الرجالية</h2>
              <p className="text-xs sm:text-sm text-[#5C5E64]">
                اختر المقاس واللون المناسب وتحقق من الكمية المتوفرة مباشرة قبل الإضافة إلى السلة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1 p-1 bg-[#EAEAE6] rounded-lg w-full md:w-auto">
                <button
                  type="button"
                  onClick={() => setSelectedSizeFilter('الكل')}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedSizeFilter === 'الكل'
                      ? 'bg-white text-[#141518] shadow-xs'
                      : 'text-[#5C5E64] hover:text-[#141518]'
                  }`}
                >
                  كل المقاسات
                </button>
                {SIZES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSelectedSizeFilter(s)}
                    className={`px-2.5 py-1.5 text-xs font-bold font-display rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      selectedSizeFilter === s
                        ? 'bg-white text-[#141518] shadow-xs'
                        : 'text-[#5C5E64] hover:text-[#141518]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-7">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-[440px] rounded-xl bg-white border border-black/8 animate-pulse"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl bg-white border border-black/8 py-14 text-center space-y-3 px-4">
              <p className="text-base font-semibold text-[#141518]">
                لا توجد قطع مطابقة للتصفية الحالية
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedSizeFilter('الكل');
                }}
                className="rounded-lg bg-[#141518] px-5 py-2 text-xs font-semibold text-white"
              >
                عرض جميع القطع
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-7">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onAddToCart={handleAddToCart}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <footer id="contact" className="bg-[#121316] text-white border-t border-white/10">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8 sm:space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-5 space-y-3">
              <p className="font-display text-lg sm:text-xl font-bold tracking-tight">باهي بوتيك · BAHI BOUTIQUE</p>
              <p className="text-sm text-white/70 leading-relaxed max-w-sm">
                وجهتك للأزياء الرجالية العصرية في الجزائر. جودة مضمونة، مقاسات دقيقة من S إلى XXL،
                وشحن موثوق لجميع الـ 69 ولاية والبلديات.
              </p>
            </div>

            <div className="md:col-span-7 space-y-4">
              <h3 className="text-sm font-bold text-[#E4BE8D]">تواصل معنا عبر منصاتنا</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeSocials.map((soc) => {
                  const content = (
                    <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3 hover:bg-white/10 transition-colors">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#D2A773]/15 text-[#E4BE8D] shrink-0">
                        {renderSocialIcon(soc.platform)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] text-white/60">{soc.label}</p>
                        <p
                          className="text-xs font-semibold text-white truncate"
                          dir={soc.platform === 'whatsapp' || soc.platform === 'phone' ? 'ltr' : 'auto'}
                        >
                          {soc.value}
                        </p>
                      </div>
                    </div>
                  );

                  if (!soc.url) {
                    return <div key={soc.id}>{content}</div>;
                  }
                  const isExternal = soc.url.startsWith('http');
                  return (
                    <a
                      key={soc.id}
                      href={soc.url}
                      target={isExternal ? '_blank' : undefined}
                      rel={isExternal ? 'noopener noreferrer' : undefined}
                    >
                      {content}
                    </a>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-white/55">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <p>© {new Date().getFullYear()} باهي بوتيك (Bahi Boutique). جميع الحقوق محفوظة.</p>
              <span className="hidden sm:inline text-white/25">·</span>
              <p dir="ltr" className="text-white/70 font-display">
                Made by <span className="font-semibold text-[#E4BE8D]">NidalX</span>
              </p>
            </div>
            <div className="flex items-center gap-5">
              <a href="#collection" className="hover:text-white transition-colors">
                التشكيلة
              </a>
              <a href="#contact" className="hover:text-white transition-colors">
                تواصل معنا
              </a>
            </div>
          </div>
        </div>
      </footer>

      <CartChoiceModal
        addedItem={justAdded}
        cartTotalCount={cartTotalCount}
        cartSubtotal={cartSubtotal}
        onContinueShopping={() => setJustAdded(null)}
        onBuyNow={() => {
          setJustAdded(null);
          setDrawerInitialView('checkout');
          setDrawerOpen(true);
        }}
      />

      <CheckoutDrawer
        isOpen={drawerOpen}
        initialView={drawerInitialView}
        cart={cart}
        products={store.products}
        wilayas={store.wilayas}
        offices={store.offices}
        overrides={store.municipalityOverrides}
        onClose={() => setDrawerOpen(false)}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onPlaceOrder={handlePlaceOrder}
      />
    </div>
  );
}
