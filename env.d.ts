/// <reference types="@dcloudio/types" />
declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<object, object, any>;
  export default component;
}
interface ImportMeta {
  readonly env: {
    readonly DEV: boolean;
    readonly VITE_API_BASE_URL?: string;
    readonly VITE_ENABLE_SERVER?: string;
    readonly VITE_ENABLE_WECHAT_CLOUD_RECORDS?: string;
    readonly VITE_ENABLE_H5_AUTH?: string;
    readonly VITE_CLOUD_RECORDS_VOLATILE?: string;
  };
}
