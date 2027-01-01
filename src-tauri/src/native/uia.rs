//! Finding and pressing buttons in other programs' windows, the way screen readers do.
use windows::core::{Interface, Result, BSTR};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
use windows::Win32::UI::Accessibility::{
    CUIAutomation8, IUIAutomation, IUIAutomation2, IUIAutomationElement, IUIAutomationInvokePattern,
    IUIAutomationLegacyIAccessiblePattern, IUIAutomationTogglePattern, ToggleState_On, TreeScope_Descendants,
    TreeScope_Element, UIA_ButtonControlTypeId, UIA_ControlTypePropertyId, UIA_HyperlinkControlTypeId,
    UIA_InvokePatternId, UIA_LegacyIAccessiblePatternId, UIA_NamePropertyId, UIA_TextControlTypeId,
    UIA_TogglePatternId, UIA_ToggleToggleStatePropertyId, UIA_CONTROLTYPE_ID,
};

use super::window::handle;

/// Other programs can hang, and then the answer has to come anyway.
const PATIENCE_MS: u32 = 1500;

pub struct Reader(IUIAutomation);

pub struct Button {
    pub name: String,
    /// For buttons that stay pressed.
    pub on: Option<bool>,
    element: IUIAutomationElement,
}

impl Reader {
    pub fn new() -> Result<Self> {
        // SAFETY: standard COM activation in the process MTA.
        unsafe {
            let automation: IUIAutomation = CoCreateInstance(&CUIAutomation8, None, CLSCTX_ALL)?;
            let patience: IUIAutomation2 = automation.cast()?;
            patience.SetConnectionTimeout(PATIENCE_MS)?;
            patience.SetTransactionTimeout(PATIENCE_MS)?;
            Ok(Reader(automation))
        }
    }

    pub fn window(&self, hwnd: isize) -> Result<IUIAutomationElement> {
        // SAFETY: a stale handle only makes the call fail.
        unsafe { self.0.ElementFromHandle(handle(hwnd)) }
    }

    /// Everything of one kind below `root`, with its name already fetched.
    fn below(&self, root: &IUIAutomationElement, kind: UIA_CONTROLTYPE_ID) -> Result<Vec<IUIAutomationElement>> {
        // SAFETY: calls on live interfaces.
        unsafe {
            let wanted = self.0.CreatePropertyCondition(UIA_ControlTypePropertyId, &kind.0.into())?;
            let fetch = self.0.CreateCacheRequest()?;
            fetch.AddProperty(UIA_NamePropertyId)?;
            fetch.AddProperty(UIA_ToggleToggleStatePropertyId)?;
            fetch.SetTreeScope(TreeScope_Element)?;
            let found = root.FindAllBuildCache(TreeScope_Descendants, &wanted, &fetch)?;
            (0..found.Length()?).map(|i| found.GetElement(i)).collect()
        }
    }

    pub fn buttons(&self, root: &IUIAutomationElement) -> Result<Vec<Button>> {
        let all = self.below(root, UIA_ButtonControlTypeId)?;
        Ok(all
            .into_iter()
            .map(|element| {
                // SAFETY: calls on a live interface.
                let state = unsafe { element.GetCachedPropertyValueEx(UIA_ToggleToggleStatePropertyId, true) };
                let on = state.ok().and_then(|v| i32::try_from(&v).ok()).map(|s| s == ToggleState_On.0);
                Button { name: cached_name(&element), on, element }
            })
            .collect())
    }

    /// The labels around a button: of the closest of its containers for which `enough` holds. Nothing outside it is
    /// read, so chats next to it stay unread.
    pub fn labels_around(
        &self,
        button: &Button,
        levels: usize,
        enough: impl Fn(&[String]) -> bool,
    ) -> Result<Vec<String>> {
        let mut at = button.element.clone();
        for _ in 0..levels {
            // SAFETY: calls on live interfaces.
            at = unsafe { self.0.ControlViewWalker()?.GetParentElement(&at)? };
            // SAFETY: as above.
            let mut labels = vec![unsafe { at.CurrentName() }.unwrap_or_default().to_string()];
            for kind in [UIA_TextControlTypeId, UIA_HyperlinkControlTypeId, UIA_ButtonControlTypeId] {
                labels.extend(self.below(&at, kind)?.iter().map(cached_name));
            }
            labels.retain(|l| !l.trim().is_empty());
            if enough(&labels) {
                return Ok(labels);
            }
        }
        Ok(Vec::new())
    }

    pub fn texts(&self, root: &IUIAutomationElement) -> Result<Vec<String>> {
        Ok(self.below(root, UIA_TextControlTypeId)?.iter().map(cached_name).collect())
    }
}

fn cached_name(element: &IUIAutomationElement) -> String {
    // SAFETY: call on a live interface; a name that was not fetched is an error.
    unsafe { element.CachedName() }.unwrap_or_else(|_| BSTR::new()).to_string()
}

impl Button {
    /// Without moving the mouse or taking the focus.
    pub fn press(&self) -> Result<()> {
        // SAFETY: calls on live interfaces.
        unsafe {
            if let Ok(p) = self.element.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId) {
                return p.Invoke();
            }
            if let Ok(p) = self.element.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId) {
                return p.Toggle();
            }
            self.element
                .GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(UIA_LegacyIAccessiblePatternId)?
                .DoDefaultAction()
        }
    }
}
