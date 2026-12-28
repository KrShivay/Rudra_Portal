package dev.rd.kit.ui;

import android.view.KeyCharacterMap;
import android.view.KeyEvent;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowKeyCharacterMap;

/**
 * Android's keymaps give Ctrl combinations no character; Robolectric's would type a "v" for Ctrl+V,
 * and the text field would treat that as typing instead of the paste shortcut.
 */
@Implements(KeyCharacterMap.class)
public class ShortcutKeyCharacterMap extends ShadowKeyCharacterMap {
    @Implementation
    protected static char nativeGetCharacter(long ptr, int keyCode, int metaState) {
        if ((metaState & KeyEvent.META_CTRL_ON) != 0) {
            return 0;
        }
        return ShadowKeyCharacterMap.nativeGetCharacter(ptr, keyCode, metaState);
    }
}
