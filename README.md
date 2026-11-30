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

## 디자이너용 설치 (빌드 없이 바로 사용)

1. [`release/figma-foundry.zip`](release/figma-foundry.zip)을 내려받아 압축을 풉니다.
2. **Figma 데스크톱 앱**에서 파일을 열고 **Plugins → Development → Import plugin from manifest…** 를 선택합니다.
3. 압축을 푼 `figma-foundry/manifest.json`을 지정합니다.
4. 이후 **Plugins → Development → Figma Foundry**로 실행합니다. 브라우저 Figma에서는 개발용 플러그인을 실행할 수 없습니다.

처음에는 원본이 아닌 복사본 파일에서 **선택 영역**으로 시험해 주세요. 적용은 Ctrl+Z로 한 번에 되돌릴 수 있지만, 미사용 항목 삭제는 되돌려지지 않을 수 있습니다.

## 전달용 zip 갱신 (개발자)

```
npm run package   # 빌드 후 release/figma-foundry.zip 생성
```

코드를 고친 뒤에는 zip을 다시 만들어 함께 커밋합니다. 이미 설치한 디자이너는 새 zip의 `dist` 폴더를 덮어쓰면 됩니다.
