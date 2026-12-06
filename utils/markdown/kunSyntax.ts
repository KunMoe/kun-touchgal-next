import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { remarkKunDirectives } from './kunDialect'
import type { KunDirectiveOptions } from './kunDialect'

// 站点 markdown 的语法阶段: CommonMark + GFM + 指令方言, 只在这里组装。
//
// 服务端渲染 (server/render/processor.ts) 在它后面接变换与输出; 可视化编辑器的往返门禁
// (roundTrip.ts) 只用到这一段。两边从同一处取, 门禁说「发布结果不变」才作数: 它比的
// 那棵树就是发布管线看到的那一棵。要加一种语法, 加在这里
export const createKunSyntaxProcessor = (
  directives: 'off' | KunDirectiveOptions['mode']
) => {
  const processor = unified().use(remarkParse).use(remarkGfm)
  if (directives !== 'off') {
    processor.use(remarkKunDirectives, { mode: directives })
  }
  return processor
}
