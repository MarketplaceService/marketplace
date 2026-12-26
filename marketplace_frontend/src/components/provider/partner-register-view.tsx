"use client";

import { StatusLabel } from "@/components/ui/status-label";
import { AddressAutocomplete } from "@/components/map/address-autocomplete";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useCurrentUser, useRefreshAuthSession } from "@/hooks/use-auth";
import { useCategories } from "@/hooks/use-discovery";
import { useRealtimeConnectionStatus } from "@/lib/realtime/realtime-socket";
import {
  useCheckServiceArea,
  useMyProviderProfile,
  useRegisterProvider,
} from "@/hooks/use-provider";
import { useServiceAreaCenter } from "@/hooks/use-service-area-center";
import { toastApiError } from "@/lib/api/api-error";
import { providerServices } from "@/services/provider.services";
import {
  createServiceDraft,
  MAX_REGISTER_SERVICES,
  RegisterServicesFields,
  type ServiceDraft,
  validateServiceDrafts,
} from "./register-services-fields";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Edit3,
  FileCheck2,
  FileText,
  Loader2,
  MapPin,
  Send,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

// Import dynamic map component with SSR disabled
const ServiceAreaMapPicker = dynamic(() => import("./service-area-map-picker"), {
  ssr: false,
  loading: () => <div className="h-80 w-full animate-pulse rounded-[10px] bg-muted" />,
});

export const STANDARD_CATEGORIES = [
  { id: "sua-dien-lanh", name: "Sửa điện lạnh" },
  { id: "sua-dien-nuoc", name: "Sửa điện nước" },
  { id: "sua-khoa-cua-cuon", name: "Sửa khóa & Cửa cuốn" },
  { id: "thong-tac-ve-sinh", name: "Thông tắc vệ sinh" },
  { id: "ve-sinh-nha-cua", name: "Vệ sinh nhà cửa" },
  { id: "thiet-bi-gia-dung", name: "Thiết bị gia dụng" },
  { id: "son-sua-chong-tham", name: "Sơn sửa & Chống thấm" },
  { id: "do-go-noi-that", name: "Đồ gỗ & Nội thất" },
];

const ALLOWED_DOC_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export interface UploadedDoc {
  name: string;
  url: string;
  file?: File;
  isObjectUrl?: boolean;
  size?: string;
  type?: string;
}

export function PartnerRegisterView() {
  const { data: user } = useCurrentUser();
  const isRealtimeConnected = useRealtimeConnectionStatus();
  const { data: providerData, isLoading } = useMyProviderProfile({
    pollWhilePendingMs: isRealtimeConnected ? undefined : 20_000,
  });
  const { data: apiCategories } = useCategories();
  const registerMutation = useRegisterProvider();
  const checkAreaMutation = useCheckServiceArea();
  const refreshSession = useRefreshAuthSession();

  const [isEditingAfterReject, setIsEditingAfterReject] = useState(false);
  const [isUploadingDocs, setIsUploadingDocs] = useState(false);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  // State chỉ cập nhật ở lần render sau, nên hai lần bấm gửi liên tiếp vẫn lọt qua; ref chặn ngay
  const submittingRef = useRef(false);

  // Admin duyệt xong thì role ở server đã là provider, nhưng session trong cache vẫn là customer
  // (header còn "Trở thành nhà cung cấp", menu thiếu "Kênh Nhà cung cấp") cho tới khi lấy lại
  const providerStatus = providerData?.status;
  const sessionRole = user?.role;
  useEffect(() => {
    if (providerStatus === "APPROVED" && sessionRole && sessionRole !== "provider") {
      void refreshSession();
    }
  }, [providerStatus, sessionRole, refreshSession]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  // Form states - để trống hoàn toàn cho khách hàng tự nhập
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [experienceYears, setExperienceYears] = useState<number | "">("");
  const [categoryId, setCategoryId] = useState("");
  const [bio, setBio] = useState("");

  // Các dịch vụ đăng ký (1 đến MAX_REGISTER_SERVICES), cùng thuộc ngành nghề chính
  const [services, setServices] = useState<ServiceDraft[]>(() => [
    createServiceDraft(),
  ]);

  const categoryOptions =
    apiCategories && apiCategories.length > 0
      ? apiCategories.map((c) => ({ id: c.id, name: c.name }))
      : STANDARD_CATEGORIES;

  // 4 KYC documents - để trống cho khách hàng tự tải lên
  const [doc1, setDoc1] = useState<UploadedDoc | null>(null);
  const [doc2, setDoc2] = useState<UploadedDoc | null>(null);
  const [doc3, setDoc3] = useState<UploadedDoc | null>(null);
  const [doc4, setDoc4] = useState<UploadedDoc | null>(null);

  // Service Area states (mặc định tâm Quận 9, TP.HCM)
  const [areaName, setAreaName] = useState("");
  const [centerLat, setCenterLat] = useState(10.8456);
  const [centerLng, setCenterLng] = useState(106.7719);
  const [radiusKm, setRadiusKm] = useState(5.0);
  const [isActive, setIsActive] = useState(true);

  // Haversine check result
  const [checkResult, setCheckResult] = useState<{
    tested: boolean;
    eligible?: boolean;
    message?: string;
  }>({ tested: false });

  // Tìm tâm vùng phục vụ bằng địa chỉ hoặc nút định vị trên bản đồ
  const centerSearch = useServiceAreaCenter({
    onCenterChange: (lat, lng) => {
      setCenterLat(lat);
      setCenterLng(lng);
    },
    onAreaNameChange: setAreaName,
  });

  const revokeDocPreview = (doc: UploadedDoc | null) => {
    if (doc?.isObjectUrl) {
      URL.revokeObjectURL(doc.url);
      objectUrlsRef.current.delete(doc.url);
    }
  };

  // Chọn tệp thực và tạo preview cục bộ (chỉ upload lên Supabase khi nộp hồ sơ)
  const handleFileChange = (
    file: File | undefined,
    currentDoc: UploadedDoc | null,
    setDoc: (doc: UploadedDoc | null) => void,
  ) => {
    if (!file) return;

    if (!ALLOWED_DOC_MIME_TYPES.has(file.type)) {
      toast.error("Tài liệu phải là file JPG, PNG, WebP hoặc PDF");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Dung lượng tệp vượt quá giới hạn 2MB");
      return;
    }

    const sizeFormatted =
      file.size < 1024 * 1024
        ? `${(file.size / 1024).toFixed(0)} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

    revokeDocPreview(currentDoc);
    const previewUrl = URL.createObjectURL(file);
    objectUrlsRef.current.add(previewUrl);

    setDoc({
      name: file.name,
      url: previewUrl,
      file,
      isObjectUrl: true,
      size: sizeFormatted,
      type: file.type,
    });
    toast.success(`Đã chọn: ${file.name}`);
  };

  const handleRemoveDoc = (
    currentDoc: UploadedDoc | null,
    setDoc: (doc: UploadedDoc | null) => void,
  ) => {
    revokeDocPreview(currentDoc);
    setDoc(null);
  };

  // Check sample addresses
  const handleCheckSample = (lat: number, lng: number, sampleLabel: string) => {
    checkAreaMutation.mutate(
      {
        latitude: lat,
        longitude: lng,
        centerLatitude: centerLat,
        centerLongitude: centerLng,
        radiusKm,
      },
      {
        onSuccess: (res) => {
          setCheckResult({
            tested: true,
            eligible: res.eligible,
            message: `${sampleLabel} → ${res.message}`,
          });
        },
        onError: () => {
          // Local fallback check
          const toRad = (v: number) => (v * Math.PI) / 180;
          const R = 6371;
          const dLat = toRad(lat - centerLat);
          const dLon = toRad(lng - centerLng);
          const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(centerLat)) *
              Math.cos(toRad(lat)) *
              Math.sin(dLon / 2) *
              Math.sin(dLon / 2);
          const d = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          const isEligible = d <= radiusKm;
          setCheckResult({
            tested: true,
            eligible: isEligible,
            message: `${sampleLabel} → Cách tâm ${d.toFixed(2)} km: ${
              isEligible ? "HỢP LỆ (trong vùng phục vụ)" : "NGOÀI VÙNG PHỤC VỤ"
            }`,
          });
        },
      },
    );
  };

  // Submit Registration
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isUploadingDocs || registerMutation.isPending) {
      return;
    }

    if (!displayName.trim()) {
      toast.error("Vui lòng nhập tên hiển thị");
      return;
    }

    const phoneClean = phone.trim();
    if (!phoneClean) {
      toast.error("Vui lòng nhập số điện thoại nhận việc");
      return;
    }

    if (!/^[0-9]{10,11}$/.test(phoneClean)) {
      toast.error("Số điện thoại không hợp lệ (phải từ 10 - 11 chữ số)");
      return;
    }

    if (experienceYears === "" || Number(experienceYears) < 0) {
      toast.error("Vui lòng nhập số năm kinh nghiệm hợp lệ");
      return;
    }

    if (!categoryId) {
      toast.error("Vui lòng chọn ngành nghề dịch vụ chính");
      return;
    }

    const servicesError = validateServiceDrafts(services);
    if (servicesError) {
      toast.error(servicesError);
      return;
    }

    if (!doc1 || !doc2 || !doc3 || !doc4) {
      toast.error(
        "Vui lòng tải lên đầy đủ 4 tài liệu xác minh (CCCD 2 mặt, chứng chỉ nghề, ảnh chân dung / đồ nghề)",
      );
      return;
    }

    const resolveDocUrl = async (
      doc: UploadedDoc,
      setDoc: (next: UploadedDoc | null) => void,
    ): Promise<string> => {
      if (!doc.file) return doc.url;
      const { fileUrl } = await providerServices.uploadDocument(doc.file);
      revokeDocPreview(doc);
      setDoc({
        name: doc.name,
        url: fileUrl,
        size: doc.size,
        type: doc.type,
      });
      return fileUrl;
    };

    submittingRef.current = true;
    let uploadedUrls: [string, string, string, string];
    try {
      setIsUploadingDocs(true);
      uploadedUrls = await Promise.all([
        resolveDocUrl(doc1, setDoc1),
        resolveDocUrl(doc2, setDoc2),
        resolveDocUrl(doc3, setDoc3),
        resolveDocUrl(doc4, setDoc4),
      ]);
    } catch (error) {
      submittingRef.current = false;
      toastApiError(error, "Không thể tải tài liệu xác minh lên máy chủ");
      return;
    } finally {
      setIsUploadingDocs(false);
    }

    registerMutation.mutate(
      {
        displayName: displayName.trim(),
        phone: phoneClean,
        experienceYears: Number(experienceYears),
        categoryId,
        bio: bio.trim(),
        documents: [
          { documentType: "ID_CARD_FRONT", fileUrl: uploadedUrls[0] },
          { documentType: "ID_CARD_BACK", fileUrl: uploadedUrls[1] },
          { documentType: "CERTIFICATE", fileUrl: uploadedUrls[2] },
          { documentType: "TOOLKIT_PHOTO", fileUrl: uploadedUrls[3] },
        ],
        serviceArea: {
          areaName: areaName.trim() || "Vùng phục vụ chính",
          centerLatitude: centerLat,
          centerLongitude: centerLng,
          radiusKm,
          isActive,
        },
        services: services.map((item) => ({
          title: item.title.trim(),
          basePrice: Number(item.basePrice),
          priceUnit: item.priceUnit,
          durationMinutes: Number(item.durationMinutes),
        })),
      },
      {
        onSuccess: () => {
          setIsEditingAfterReject(false);
        },
        onSettled: () => {
          submittingRef.current = false;
        },
      },
    );
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-32 text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Verification status logic
  const actualStatus = providerData?.status ?? "UNREGISTERED";
  const profile = providerData?.profile;

  // View state determination:
  const showPendingView = actualStatus === "PENDING" && !isEditingAfterReject;
  const showRejectedView = actualStatus === "REJECTED" && !isEditingAfterReject;
  const showApprovedView = actualStatus === "APPROVED";

  const uploadedCount = [doc1, doc2, doc3, doc4].filter(Boolean).length;

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 font-sans sm:px-6 sm:py-8">
      {/* Breadcrumb & Tiêu đề */}
      <div className="mb-6">
        <div className="mb-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
          <Link
            href="/"
            className="transition-colors hover:text-foreground"
          >
            Trang chủ
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="font-medium text-foreground">Hồ sơ đối tác</span>
        </div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Đăng ký làm thợ
        </h1>
      </div>

      {/* ========================================================================= */}
      {/* VIEW STATE 2: PENDING (Chờ duyệt)                                         */}
      {/* ========================================================================= */}
      {showPendingView && (
        <div className="space-y-6">
          <div className="rounded-[10px] border border-warning/35 bg-card p-6 sm:p-8">
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-lg font-semibold text-foreground">Hồ sơ đăng ký</h2>
                  <StatusLabel tone="attention">Chờ duyệt</StatusLabel>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Thời gian xét duyệt thường từ 24 đến 48 giờ làm việc. Bạn sẽ nhận thông báo khi hồ sơ được duyệt.
                </p>
              </div>
            </div>

            {/* Summary grid phẳng */}
            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-border pt-6 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md bg-muted/45 p-3.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Tên hiển thị
                </span>
                <p className="mt-1 font-semibold text-foreground">
                  {profile?.displayName || "Chưa cập nhật"}
                </p>
              </div>
              <div className="rounded-md bg-muted/45 p-3.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Số điện thoại nhận việc
                </span>
                <p className="mt-1 font-mono font-semibold text-foreground tabular-nums">
                  {profile?.phone || "Chưa cập nhật"}
                </p>
              </div>
              <div className="rounded-md bg-muted/45 p-3.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Kinh nghiệm làm việc
                </span>
                <p className="mt-1 font-semibold text-foreground">
                  <span className="font-mono tabular-nums">{profile?.experienceYears ?? 0}</span> năm kinh nghiệm
                </p>
              </div>
              <div className="rounded-md bg-muted/45 p-3.5">
                <span className="text-xs font-medium text-muted-foreground">
                  Vùng phục vụ ban đầu
                </span>
                <p className="mt-1 font-semibold text-foreground">
                  Bán kính <span className="font-mono tabular-nums">{profile?.serviceAreas?.[0]?.radiusKm ?? 5}</span> km
                </p>
              </div>
            </div>

            {/* 4 KYC documents status */}
            <div className="mt-6">
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">
                Tài liệu đang chờ thẩm định (4/4 tài liệu)
              </h3>
              <div className="divide-y divide-border border-t border-border">
                {[
                  { title: "CCCD / CMND Mặt trước", type: "ID_CARD_FRONT" },
                  { title: "CCCD / CMND Mặt sau", type: "ID_CARD_BACK" },
                  {
                    title: "Chứng chỉ nghề / Bằng cấp kỹ thuật",
                    type: "CERTIFICATE",
                  },
                  {
                    title: "Ảnh chụp chân dung & Đồ nghề tác nghiệp",
                    type: "TOOLKIT_PHOTO",
                  },
                ].map((doc, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <FileCheck2 className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium text-foreground">
                        {doc.title}
                      </span>
                    </div>
                    <StatusLabel tone="attention">Chờ duyệt</StatusLabel>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span>
                  Mã hồ sơ:{" "}
                  <span className="font-mono text-foreground">
                    #{profile?.id?.slice(0, 8) ?? "SG-KYC-PENDING"}
                  </span>
                </span>
                <span>— Đã gửi hồ sơ thành công</span>
              </p>
              <div className="flex items-center gap-2">
                <Link
                  href="/"
                  className="rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  Về Trang chủ
                </Link>
                <Link
                  href="/account"
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                >
                  <User className="h-4 w-4" />
                  <span>Về Trang tài khoản</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW STATE 3: REJECTED (Bị từ chối)                                       */}
      {/* ========================================================================= */}
      {showRejectedView && (
        <div className="space-y-6">
          <div className="rounded-[10px] border border-destructive/35 bg-card p-6 sm:p-8">
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-lg font-semibold text-foreground">Hồ sơ đăng ký</h2>
                  <StatusLabel>Đã từ chối</StatusLabel>
                </div>
              </div>
            </div>

            {/* Admin rejection reason */}
            <div className="mt-6 rounded-md bg-destructive-subtle/40 p-4 sm:p-5">
              <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-destructive">
                <AlertCircle className="h-4 w-4" />
                <span>Lý do từ chối từ Ban Quản trị:</span>
              </div>
              <p className="text-sm font-medium leading-relaxed text-foreground">
                &quot;
                {profile?.rejectionReason ||
                  "Ảnh chụp giấy tờ chưa đủ độ nét, vui lòng cập nhật lại tài liệu và gửi lại hồ sơ để được phê duyệt."}
                &quot;
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                <span>
                  Người thẩm định:{" "}
                  <strong>Ban Quản trị Servigo</strong>
                </span>
                <span>
                  — Thời gian:{" "}
                  <span className="font-mono tabular-nums">
                    {profile?.updatedAt
                      ? new Date(profile.updatedAt).toLocaleString("vi-VN")
                      : "Gần đây"}
                  </span>
                </span>
              </div>
            </div>

            {/* Reopen editing action */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
              <Link
                href="/"
                className="text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                ← Quay lại trang chủ khách hàng
              </Link>
              <button
                type="button"
                onClick={() => {
                  if (profile) {
                    const savedServices = (profile.services ?? []).slice(
                      0,
                      MAX_REGISTER_SERVICES,
                    );
                    const area = profile.serviceAreas?.[0];
                    const toUploadedDoc = (
                      documentType: string,
                      fallbackName: string,
                    ): UploadedDoc | null => {
                      const found = profile.documents?.find(
                        (d) => d.documentType === documentType,
                      );
                      if (!found?.fileUrl || found.fileUrl.startsWith("data:")) {
                        return null;
                      }
                      const isPdf = /\.pdf(\?|$)/i.test(found.fileUrl);
                      return {
                        name: `${fallbackName}.${isPdf ? "pdf" : "jpg"}`,
                        url: found.fileUrl,
                        type: isPdf ? "application/pdf" : "image/jpeg",
                      };
                    };

                    setDisplayName(profile.displayName || "");
                    setPhone(profile.phone || "");
                    setExperienceYears(profile.experienceYears ?? "");
                    setBio(profile.bio || "");
                    setCategoryId(
                      savedServices[0]?.categoryId || profile.categoryId || "",
                    );
                    setServices(
                      savedServices.length > 0
                        ? savedServices.map((item) =>
                            createServiceDraft({
                              title: item.title || "",
                              basePrice: Number(item.basePrice),
                              priceUnit: item.priceUnit || "FIXED",
                              durationMinutes: item.durationMinutes || 60,
                            }),
                          )
                        : [createServiceDraft()],
                    );
                    if (area) {
                      setAreaName(area.areaName || "");
                      setCenterLat(Number(area.centerLatitude));
                      setCenterLng(Number(area.centerLongitude));
                      setRadiusKm(Number(area.radiusKm));
                      setIsActive(Boolean(area.isActive));
                    }
                    setDoc1(toUploadedDoc("ID_CARD_FRONT", "cccd_mat_truoc"));
                    setDoc2(toUploadedDoc("ID_CARD_BACK", "cccd_mat_sau"));
                    setDoc3(toUploadedDoc("CERTIFICATE", "chung_chi_nghe"));
                    setDoc4(toUploadedDoc("TOOLKIT_PHOTO", "anh_do_nghe"));
                  }
                  setIsEditingAfterReject(true);
                }}
                className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Edit3 className="h-4 w-4" />
                <span>Chỉnh sửa &amp; Gửi lại hồ sơ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW STATE 4: APPROVED (Đã được duyệt)                                    */}
      {/* ========================================================================= */}
      {showApprovedView && (
        <div className="rounded-[10px] border border-primary/35 bg-card p-8 text-center">
          <StatusLabel tone="success" className="text-base font-semibold">Đã duyệt hồ sơ thợ</StatusLabel>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/account"
              className="rounded-md border border-border px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Hồ sơ của tôi
            </Link>
            <Link
              href="/provider"
              className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Bắt đầu nhận dịch vụ
            </Link>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW STATE 1: UNREGISTERED OR RE-EDITING FORM                             */}
      {/* ========================================================================= */}
      {!showPendingView && !showRejectedView && !showApprovedView && (
        <div className="space-y-6">
          {/* Linked Customer Account Banner */}
          <section className="flex flex-col items-start justify-between gap-4 rounded-[10px] border border-border bg-card p-5 sm:flex-row sm:items-center sm:p-6">
            <div className="flex items-center gap-4">
              <div className="relative">
                <Avatar className="h-12 w-12 rounded-md border border-border">
                  {user?.image && (
                    <AvatarImage
                      src={user.image}
                      alt={user.name}
                      className="rounded-md object-cover"
                    />
                  )}
                  <AvatarFallback className="rounded-md bg-muted text-base font-semibold text-foreground">
                    {user?.name ? user.name[0].toUpperCase() : "K"}
                  </AvatarFallback>
                </Avatar>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-foreground">
                    {user?.name || "Khách hàng"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {user?.email || "user@servigo.test"}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Khi hồ sơ được duyệt, tài khoản này sẽ có quyền nhận việc.
                </p>
              </div>
            </div>
          </section>

          <form
            onSubmit={handleSubmit}
            className="space-y-6"
          >
            {/* ------------------------------------------------------------- */}
            {/* SECTION 1: THÔNG TIN NHÀ CUNG CẤP                             */}
            {/* ------------------------------------------------------------- */}
            <section className="rounded-[10px] border border-border bg-card p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-sm font-semibold tabular-nums">
                    1
                  </div>
                  <div>
                    <h2 className="font-serif text-lg font-semibold text-foreground">
                      Thông tin thợ
                    </h2>
                  </div>
                </div>
                <span className="text-xs font-medium text-muted-foreground">
                  Bắt buộc
                </span>
              </div>

              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-foreground">
                      Tên hiển thị{" "}
                      <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="VD: Điện Lạnh Hoàng Nam"
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Tên này sẽ hiển thị công khai trên danh bạ và trang chi tiết
                      dịch vụ.
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-foreground">
                      Số điện thoại nhận việc{" "}
                      <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={11}
                      required
                      value={phone}
                      onChange={(e) => {
                        const numericOnly = e.target.value.replace(/\D/g, "");
                        setPhone(numericOnly);
                      }}
                      placeholder="VD: 0912345882"
                      className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm text-foreground tabular-nums placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Chỉ nhập chữ số liên hệ trực tiếp khi khách hàng đặt lịch dịch
                      vụ.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-foreground">
                      Số năm kinh nghiệm <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={50}
                      value={experienceYears}
                      onChange={(e) =>
                        setExperienceYears(
                          e.target.value === "" ? "" : Number(e.target.value),
                        )
                      }
                      placeholder="VD: 5"
                      className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm text-foreground tabular-nums placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
                    />
                    <p className="mt-1 text-xs text-muted-foreground">
                      Số năm kinh nghiệm làm nghề thực tế (tối thiểu 0 năm).
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-foreground">
                      Ngành nghề dịch vụ chính{" "}
                      <span className="text-destructive">*</span>
                    </label>
                    <select
                      required
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="h-10 w-full cursor-pointer rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
                    >
                      <option value="">-- Chọn ngành nghề dịch vụ --</option>
                      {categoryOptions.map((cat) => (
                        <option
                          key={cat.id}
                          value={cat.id}
                        >
                          {cat.name}
                        </option>
                      ))}
                    </select>

                    <p className="mt-1 text-xs text-muted-foreground">
                      Chọn 1 trong 8 danh mục; mọi dịch vụ bên dưới thuộc ngành
                      này.
                    </p>
                  </div>
                </div>

                {/* Các dịch vụ đăng ký, cùng thuộc ngành nghề chính */}
                <RegisterServicesFields
                  items={services}
                  onChange={setServices}
                />

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-foreground">
                    Giới thiệu tay nghề &amp; Kinh nghiệm làm việc
                  </label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Mô tả kỹ năng, cam kết chất lượng, các dòng máy hoặc thiết bị sở trường..."
                    className="w-full resize-none rounded-md border border-input bg-background p-3 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
                  />
                </div>
              </div>
            </section>

            {/* ------------------------------------------------------------- */}
            {/* SECTION 2: TÀI LIỆU XÁC MINH KYC                             */}
            {/* ------------------------------------------------------------- */}
            <section className="rounded-[10px] border border-border bg-card p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-sm font-semibold tabular-nums">
                    2
                  </div>
                  <div>
                    <h2 className="font-serif text-lg font-semibold text-foreground">
                      Tài liệu xác minh
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Tải lên tệp ảnh hoặc PDF rõ nét, dung lượng tối đa 2MB mỗi tệp
                    </p>
                  </div>
                </div>
                <StatusLabel tone={uploadedCount === 4 ? "success" : "neutral"}>
                  {uploadedCount}/4 tài liệu đã chọn
                </StatusLabel>
              </div>

              <div className="divide-y divide-border">
                {[
                  {
                    title: "1. CCCD / CMND Mặt trước",
                    type: "ID_CARD_FRONT",
                    doc: doc1,
                    setDoc: setDoc1,
                  },
                  {
                    title: "2. CCCD / CMND Mặt sau",
                    type: "ID_CARD_BACK",
                    doc: doc2,
                    setDoc: setDoc2,
                  },
                  {
                    title: "3. Chứng chỉ nghề / Bằng cấp kỹ thuật",
                    type: "CERTIFICATE",
                    doc: doc3,
                    setDoc: setDoc3,
                  },
                  {
                    title: "4. Ảnh chụp chân dung & Bộ đồ nghề tác nghiệp",
                    type: "TOOLKIT_PHOTO",
                    doc: doc4,
                    setDoc: setDoc4,
                  },
                ].map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col items-start justify-between gap-4 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-3.5 sm:items-center">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-foreground">
                        {item.doc?.url && item.doc.type?.startsWith("image/") ? (
                          <img
                            src={item.doc.url}
                            alt={item.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <FileText className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {item.title}
                          </span>
                          <span className="font-bold text-destructive">*</span>
                          <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                            {item.type}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {item.doc ? (
                            <span className="flex items-center gap-1 font-medium text-success">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{item.doc.name}</span>
                              {item.doc.size && (
                                <span className="font-mono text-muted-foreground tabular-nums">
                                  ({item.doc.size})
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="italic text-muted-foreground">
                              Chưa có tệp nào được chọn (JPG, PNG, PDF tối đa 2MB)
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      {item.doc && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDoc(item.doc, item.setDoc)}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-destructive-subtle hover:text-destructive"
                          title="Xóa tệp"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted">
                        <Upload className="h-3.5 w-3.5 text-primary" />
                        <span>{item.doc ? "Chọn tệp khác" : "Chọn tệp"}</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            handleFileChange(file, item.doc, item.setDoc);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* ------------------------------------------------------------- */}
            {/* SECTION 3: THIẾT LẬP KHU VỰC PHỤC VỤ (LEAFLET MAP)            */}
            {/* ------------------------------------------------------------- */}
            <section className="rounded-[10px] border border-border bg-card p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-sm font-semibold tabular-nums">
                    3
                  </div>
                  <div>
                    <h2 className="font-serif text-lg font-semibold text-foreground">
                      Vùng phục vụ
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Cấu hình tọa độ tâm và bán kính hoạt động từ <span className="font-mono tabular-nums">2.0</span> km đến <span className="font-mono tabular-nums">20.0</span> km
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-muted-foreground">
                  Leaflet Map
                </span>
              </div>

              {/* Map container */}
              <div className="mb-5 space-y-3">
                <div>
                  <label
                    htmlFor="service-area-center-search"
                    className="mb-1 block text-xs font-semibold text-muted-foreground"
                  >
                    Tìm địa chỉ trung tâm phục vụ
                  </label>
                  <AddressAutocomplete
                    id="service-area-center-search"
                    value={centerSearch.searchText}
                    onValueChange={centerSearch.setSearchText}
                    onPlaceSelect={centerSearch.selectPlace}
                    near={{ latitude: centerLat, longitude: centerLng }}
                    placeholder="VD: Lê Văn Việt, Quận 9, TP. Hồ Chí Minh"
                  />
                </div>

                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <span>
                    Bấm trên bản đồ, kéo marker, hoặc bấm nút định vị ở góc bản đồ để
                    thay đổi tọa độ tâm
                  </span>
                </p>

                <ServiceAreaMapPicker
                  latitude={centerLat}
                  longitude={centerLng}
                  radiusKm={radiusKm}
                  onChangeCenter={(lat, lng) => {
                    setCenterLat(lat);
                    setCenterLng(lng);
                  }}
                  onLocated={(lat, lng) => void centerSearch.describeLocation(lat, lng)}
                />
              </div>

              {/* Inputs & Slider (phẳng, không lồng card) */}
              <div className="space-y-5 border-t border-border pt-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Ghi chú / Tên gợi nhớ vùng{" "}
                      <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={areaName}
                      onChange={(e) => setAreaName(e.target.value)}
                      placeholder="VD: Khu vực Quận 1 & lân cận"
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Vĩ độ{" "}
                      <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="number"
                      step={0.000001}
                      value={centerLat}
                      onChange={(e) => setCenterLat(parseFloat(e.target.value) || 0)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm text-foreground tabular-nums focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-muted-foreground">
                      Kinh độ{" "}
                      <span className="text-destructive">*</span>
                    </label>
                    <input
                      type="number"
                      step={0.000001}
                      value={centerLng}
                      onChange={(e) => setCenterLng(parseFloat(e.target.value) || 0)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono text-sm text-foreground tabular-nums focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/20"
                    />
                  </div>
                </div>

                {/* Radius Slider */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      Bán kính phục vụ:{" "}
                      <span className="font-mono text-sm font-semibold text-primary tabular-nums">
                        {radiusKm.toFixed(1)} km
                      </span>
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Giới hạn tiêu chuẩn: <span className="font-mono tabular-nums">2.0 km – 20.0 km</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                      2 km
                    </span>
                    <input
                      type="range"
                      min={2}
                      max={20}
                      step={0.5}
                      value={radiusKm}
                      onChange={(e) => setRadiusKm(parseFloat(e.target.value))}
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-md bg-muted accent-primary"
                    />
                    <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                      20 km
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    id="area-active-checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 cursor-pointer rounded border-input accent-primary"
                  />
                  <label
                    htmlFor="area-active-checkbox"
                    className="cursor-pointer text-xs font-semibold text-foreground"
                  >
                    Kích hoạt vùng phục vụ này ngay khi hồ sơ được duyệt
                  </label>
                </div>
              </div>

              {/* Haversine distance test tool */}
              <div className="mt-5 space-y-3 border-t border-border pt-5">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <span className="text-xs font-semibold text-foreground">
                    Kiểm tra địa chỉ khách hàng nằm trong vùng phục vụ (Haversine
                    Formula)
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Công cụ tính khoảng cách thực tế từ tọa độ khách hàng đến tâm vùng
                  phục vụ. Bấm thử các vị trí mẫu để kiểm tra tính hợp lệ:
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleCheckSample(
                        10.785,
                        106.695,
                        "Vị trí 1: Nguyễn Thị Minh Khai, Q.1 (~1.1 km)",
                      )
                    }
                    className="cursor-pointer rounded-md border border-primary/35 bg-accent/35 px-3 py-1.5 text-xs font-medium text-accent-foreground transition-colors hover:bg-accent"
                  >
                    Vị trí 1: Quận 1 (~1.1 km - Hợp lệ)
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleCheckSample(
                        10.885,
                        106.595,
                        "Vị trí 2: Thị trấn Hóc Môn (~16.8 km)",
                      )
                    }
                    className="cursor-pointer rounded-md border border-destructive/35 bg-destructive-subtle/40 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive-subtle"
                  >
                    Vị trí 2: Hóc Môn (~16.8 km - Ngoài vùng)
                  </button>
                </div>

                {checkResult.tested && (
                  <StatusLabel
                    tone={checkResult.eligible ? "success" : "error"}
                    className="mt-2 text-sm"
                  >
                    {checkResult.message}
                  </StatusLabel>
                )}
              </div>
            </section>

            {/* Terms commitment */}
            <div className="rounded-[10px] border border-border bg-card p-5">
              <label className="flex cursor-pointer select-none items-start gap-3">
                <input
                  type="checkbox"
                  required
                  defaultChecked
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-input accent-primary"
                />
                <div className="text-xs leading-relaxed text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    Cam kết tính chính xác của hồ sơ:
                  </span>{" "}
                  Tôi xác nhận các thông tin và tài liệu cung cấp ở trên là chính
                  xác, đồng thời đồng ý tuân thủ quy định dành cho Thợ trên
                  nền tảng Servigo.
                </div>
              </label>
            </div>

            {/* Submit Button */}
            <div className="pt-2 text-center">
              <button
                type="submit"
                disabled={isUploadingDocs || registerMutation.isPending}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-5 py-3 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 sm:w-auto sm:min-w-80"
              >
                {isUploadingDocs ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Đang tải tài liệu lên...</span>
                  </>
                ) : registerMutation.isPending ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Đang gửi hồ sơ...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-5 w-5" />
                    <span>Gửi hồ sơ đăng ký</span>
                  </>
                )}
              </button>
              <p className="mt-2 text-xs text-muted-foreground">
                Sau khi gửi, hồ sơ sẽ tự động chuyển sang trạng thái chờ duyệt.
              </p>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
