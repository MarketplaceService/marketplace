import axios, { AxiosError } from "axios";
import { toast } from "sonner";

declare module "axios" {
  interface AxiosRequestConfig {
    /**
     * Không hiện toast lỗi 403 và lỗi mất kết nối. Dùng cho request chạy nền như polling,
     * để mất mạng không làm toast hiện lại sau mỗi vài giây. 401 vẫn chuyển sang trang đăng nhập.
     */
    silent?: boolean;
  }
}

const axiosInstance = axios.create({
  baseURL: "/api/nest",
  // Backend trên Render free ngủ sau 15 phút không có request và cần tới khoảng 1 phút để thức,
  // nên request đầu tiên sau đó có thể chậm. Để 65 giây cho request đó không bị báo mất kết nối
  timeout: 65000,
  headers: {
    "Content-Type": "application/json",
  },
});

axiosInstance.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (error.response?.status === 401 && typeof window !== "undefined") {
      const path = window.location.pathname;

      const redirect = encodeURIComponent(path + window.location.search);

      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = `/auth/signin?redirect=${redirect}`;
    }

    const silent = error.config?.silent === true;

    if (error.response?.status === 403 && typeof window !== "undefined" && !silent) {
      toast.error("Bạn không có quyền thực hiện thao tác này");
    }

    if (!error.response && typeof window !== "undefined" && !silent) {
      toast.error("Không kết nối được máy chủ, vui lòng thử lại sau");
    }

    return Promise.reject(error);
  },
);

export default axiosInstance;
