import { useEffect, useMemo, useState } from "react";
import { getBasePersonas, postDevChat } from "../api/client";
import type { BasePersona, DevChatTurn } from "../types/conversation";

type Mode = "configure" | "dialog";

export function DevPartnerTab() {
}

// ----------------------------------------------------------------------
// Configure mode: 重ね合わせ係数を作って「対話モードに移行」する
// ----------------------------------------------------------------------
function ConfigureMode({
}

// ----------------------------------------------------------------------
// Dialog mode: 対話画面。重ね合わせサマリと「編集に戻る」ボタンを表示。
// ----------------------------------------------------------------------
function DialogMode({
}
