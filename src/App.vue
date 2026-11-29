<script setup lang="ts">
import { onLaunch } from "@dcloudio/uni-app";
import { syncStore } from "@/store/sync";

onLaunch(() => {
  console.info("我们的衣柜已启动");
  syncStore.initialize();
});
</script>

<style>
page {
  min-height: 100%;
  background: #fffaf0;
  color: #3f3a2f;
  font-family:
    -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei",
    sans-serif;
}

view,
text,
input,
button,
textarea {
  box-sizing: border-box;
}

button::after {
  border: 0;
}

.card {
  border: 1rpx solid rgba(116, 100, 59, 0.1);
  border-radius: 30rpx;
  background: #fffef9;
  box-shadow: 0 14rpx 40rpx rgba(97, 78, 31, 0.07);
}

.primary-button,
.secondary-button,
.text-button,
.danger-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 76rpx;
  margin: 0;
  padding: 0 30rpx;
  border-radius: 22rpx;
  font-size: 27rpx;
  line-height: 1;
}

.primary-button {
  background: #f4c951;
  color: #4f421e;
  font-weight: 750;
  box-shadow: 0 10rpx 24rpx rgba(191, 143, 24, 0.18);
}

.secondary-button {
  background: #f4f0e4;
  color: #655e50;
}

.text-button {
  min-height: 58rpx;
  padding: 0 16rpx;
  background: transparent;
  color: #8a7231;
}

.danger-button {
  background: #fff0eb;
  color: #b15c48;
}

.section-title {
  color: #4b4539;
  font-size: 31rpx;
  font-weight: 750;
}

.muted {
  color: #968c79;
}

@media (min-width: 900px) {
  .card {
    border-radius: 20px;
    box-shadow: 0 10px 30px rgba(97, 78, 31, 0.06);
  }

  .primary-button,
  .secondary-button,
  .text-button,
  .danger-button {
    min-height: 40px;
    padding: 0 18px;
    border-radius: 12px;
    font-size: 14px;
  }

  .text-button {
    min-height: 34px;
    padding: 0 10px;
  }

  .section-title {
    font-size: 18px;
  }
}
</style>
