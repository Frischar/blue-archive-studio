import 'csstype'

// Electron 的窗口拖拽区属性，标准 CSS 类型里没有
declare module 'csstype' {
  interface Properties {
    WebkitAppRegion?: 'drag' | 'no-drag'
  }
}
