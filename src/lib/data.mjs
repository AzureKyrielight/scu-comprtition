/**
 * 构建时数据加载：读取 src/content 下的 JSON 文件。
 * 浏览器端不直接 import 这个文件；页面会把数据以 JSON 形式嵌进 HTML，客户端再用同一套逻辑重算。
 */
import { BASE } from '../config.mjs';
import { todayInShanghai } from './dates.mjs';

const seriesModules = import.meta.glob('../content/series/*.json', {
  eager: true,
  import: 'default',
});

const editionModules = import.meta.glob('../content/editions/*.json', {
  eager: true,
  import: 'default',
});

export function loadBundle() {
  const series = Object.values(seriesModules).sort((a, b) =>
    String(a.name).localeCompare(String(b.name), 'zh-Hans-CN'),
  );
  const editions = Object.values(editionModules).sort(
    (a, b) => b.year - a.year || String(a.seriesId).localeCompare(String(b.seriesId)),
  );
  return {
    series,
    editions,
    generatedAt: todayInShanghai(),
    base: BASE,
  };
}
