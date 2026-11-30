function pageOf(node: BaseNode): PageNode | null {
  let n: BaseNode | null = node
  while (n && n.type !== 'PAGE') n = n.parent
  return n
}

/**
 * 노드를 선택하고 화면에 맞춘다. 페이지가 다르면 첫 노드의 페이지로 전환하고,
 * 그 페이지에 있는 노드만 선택한다. 읽기 전용 동작이라 문서를 변경하지 않는다.
 */
export async function selectNodes(ids: string[]) {
  const found = (await Promise.all(ids.map((id) => figma.getNodeByIdAsync(id)))).filter(
    (n): n is SceneNode => !!n && n.type !== 'DOCUMENT' && n.type !== 'PAGE' && !n.removed,
  )
  const page = found.length ? pageOf(found[0]) : null
  if (!page) {
    figma.notify('해당 노드를 찾을 수 없습니다. 삭제되었거나 이동했을 수 있습니다.')
    return
  }
  if (page !== figma.currentPage) await figma.setCurrentPageAsync(page)
  const onPage = found.filter((n) => pageOf(n) === page)
  figma.currentPage.selection = onPage
  figma.viewport.scrollAndZoomIntoView(onPage)
  if (onPage.length < found.length) figma.notify(`다른 페이지의 ${found.length - onPage.length}개는 선택에서 제외했습니다.`)
}
