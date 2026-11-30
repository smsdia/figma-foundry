# Figma Foundry

흩어진 디자인 속성을 재사용 가능한 디자인 시스템으로 변환하는 Figma 플러그인입니다. 설계는 Notion 문서를 따릅니다.

```
npm install
npm run build      # dist/code.js, dist/ui.html
npm run watch
npm test
npm run typecheck
```

Figma Desktop에서 Plugins → Development → Import plugin from manifest… 를 선택하고 이 폴더의 `manifest.json`을 지정합니다.
