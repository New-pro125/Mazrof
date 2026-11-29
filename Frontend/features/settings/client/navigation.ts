import type { MouseEvent } from "react";

import type { PageNameEnum } from "../domain/navigation";

export function handleOnClick(
  event: MouseEvent<HTMLButtonElement>,
  pageName: PageNameEnum,
  setPageName: (pageName: PageNameEnum) => void,
) {
  event.preventDefault();
  setPageName(pageName);
}
