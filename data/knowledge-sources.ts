import sources from "./knowledge-sources.json";

// 通过独立 TS 模块共享 JSON，使小程序编译器生成稳定的数据分包，避免与页面入口合并。
export default sources;
