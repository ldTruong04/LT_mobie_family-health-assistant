/** Bảng đổi emoji cũ → tên icon Material Design (dùng cho dữ liệu còn lưu emoji, vd. icon trong thông báo) */
export const EMOJI_ICON_MAP: Record<string, string> = {
  '✕': 'close', '✖': 'close', '❌': 'close-circle-outline', '✓': 'check', '✔': 'check', '✅': 'check-circle-outline',
  '⚠': 'alert-outline', '🚨': 'alarm-light-outline', '🛑': 'hand-back-right-outline', '❗': 'exclamation-thick', '❓': 'help-circle-outline',
  'ℹ': 'information-outline', '💡': 'lightbulb-on-outline', '✨': 'star-four-points-outline', '⭐': 'star-outline', '🎉': 'party-popper',
  '💊': 'pill', '💉': 'needle', '🩺': 'stethoscope', '🏥': 'hospital-building', '🧪': 'test-tube', '🩸': 'water-outline',
  '🩻': 'radiology-box-outline', '🫁': 'lungs', '🫀': 'heart-pulse', '💓': 'heart-pulse', '❤': 'heart-outline', '🌡': 'thermometer',
  '⚖': 'scale-bathroom', '📏': 'ruler', '🦴': 'bone', '🧠': 'brain', '💧': 'water-outline', '🫧': 'water-opacity', '🛌': 'bed-outline',
  '📅': 'calendar-month-outline', '📆': 'calendar-month-outline', '🗓': 'calendar-outline', '⏰': 'alarm', '⏱': 'timer-outline',
  '⏳': 'timer-sand', '🕒': 'clock-outline', '🔔': 'bell-outline', '🔕': 'bell-off-outline',
  '📷': 'camera-outline', '📸': 'camera-outline', '🖼': 'image-outline', '🎙': 'microphone-outline', '🗣': 'account-voice',
  '🔊': 'volume-high', '🔇': 'volume-off', '📋': 'clipboard-text-outline', '📄': 'file-document-outline', '📁': 'folder-outline',
  '📝': 'note-edit-outline', '✏': 'pencil-outline', '✍': 'pencil-outline', '📖': 'book-open-page-variant-outline', '📚': 'bookshelf',
  '📌': 'pin-outline', '📎': 'paperclip', '📍': 'map-marker-outline', '🗺': 'map-outline', '🏷': 'tag-outline',
  '🗑': 'trash-can-outline', '🔍': 'magnify', '🔄': 'refresh', '📤': 'export-variant', '💾': 'content-save-outline', '➕': 'plus',
  '🔐': 'lock-outline', '🔑': 'key-outline', '👁': 'eye-outline', '👀': 'eye-outline', '🔦': 'flashlight', '⚡': 'lightning-bolt-outline',
  '🔥': 'fire', '🚀': 'rocket-launch-outline', '🎯': 'bullseye-arrow', '🏁': 'flag-checkered', '🏆': 'trophy-outline', '👑': 'crown-outline',
  '🛡': 'shield-check-outline', '💳': 'credit-card-outline', '🪪': 'card-account-details-outline', '💵': 'cash', '💰': 'cash-multiple',
  '🛒': 'cart-outline', '📊': 'chart-bar', '📈': 'trending-up', '📉': 'trending-down',
  '🤖': 'robot-outline', '💬': 'message-text-outline', '📞': 'phone-outline', '📱': 'cellphone', '📲': 'cellphone-arrow-down',
  '📡': 'access-point', '📩': 'email-outline', '📭': 'email-open-outline',
  '👤': 'account-outline', '👥': 'account-group-outline', '👨': 'face-man-outline', '👩': 'face-woman-outline', '👦': 'human-male-boy',
  '👧': 'human-female-girl', '👶': 'baby-face-outline', '👵': 'human-cane', '👋': 'hand-wave-outline', '✋': 'hand-back-right-outline',
  '🤝': 'handshake-outline', '♂': 'gender-male', '♀': 'gender-female', '⚧': 'gender-male-female', '🎂': 'cake-variant-outline',
  '🏠': 'home-outline', '🚪': 'door-open', '🏭': 'factory', '☀': 'white-balance-sunny', '🌅': 'weather-sunset-up',
  '🌆': 'weather-sunset-down', '🌙': 'weather-night', '🌤': 'weather-partly-cloudy', '🍵': 'tea-outline', '🥄': 'silverware-spoon',
  '🔢': 'numeric', '⏸': 'pause', '⏹': 'stop',
  '🔴': 'circle', '🟠': 'circle', '🟡': 'circle', '🟢': 'circle', '🟣': 'circle', '⚪': 'circle-outline',
};

/** Màu riêng cho các icon mang nghĩa trạng thái */
export const EMOJI_ICON_COLOR: Record<string, string> = {
  '🔴': '#DC2626', '🟠': '#F97316', '🟡': '#EAB308', '🟢': '#16A34A', '🟣': '#8B5CF6',
  '⚠': '#D97706', '🚨': '#DC2626', '❌': '#DC2626', '✅': '#16A34A', '❤': '#E11D48', '🛑': '#DC2626',
};
