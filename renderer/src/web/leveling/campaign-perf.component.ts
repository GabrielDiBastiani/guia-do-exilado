import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { bridge } from '../background/bridge';
import { DataService } from '../background/data.service';
import { LogWatcherService } from '../background/log-watcher.service';
import { I18n, TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import { CampaignPerfChartComponent } from './campaign-perf-chart.component';
import { CampaignState } from './campaign.state';
import { GuideEngine } from './guide-engine.service';
import { RewardsService } from './rewards.service';
import { buildProgressJsonFilename, formatProgressJson, formatProgressMarkdown, type ProgressExportActSplit, type ProgressExportInput } from './progress-export';
import { TimerService, formatSeconds } from './timer.service';

@Component({
  selector: 'app-campaign-perf',
  host: { style: 'display: contents' },
  imports: [TPipe, IconComponent, CampaignPerfChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './campaign-perf.component.html',
  styleUrls: ['./campaign-shared.scss', './campaign-perf.component.scss'],
})
export class CampaignPerfComponent {
  protected guide = inject(GuideEngine);
  protected i18n = inject(I18n);
  protected timer = inject(TimerService);
  protected readonly state = inject(CampaignState);
  private data = inject(DataService);
  private log = inject(LogWatcherService);
  private rewards = inject(RewardsService);

  protected readonly pct = computed(() => {
    const n = this.guide.steps().length;
    return n ? ((this.guide.index() + 1) / n) * 100 : 0;
  });

  protected goToAct(act: number): void {
    this.guide.goToAct(act);
    this.state.showCurrentAct();
    this.state.view.set('progress');
  }

  protected readonly bestTotal = computed(() => formatSeconds((this.state.best()?.acts ?? []).reduce((a, b) => a + b, 0)));

  protected readonly overallDiff = computed(() => {
    const best = this.state.best();
    const run = this.timer.run();
    if (!best || !run) return null;
    const rows = this.state.perfActs().filter((a) => a.comparable);
    if (!rows.length) return null;
    const d = rows.reduce((n, a) => n + (a.secs - a.rec), 0);
    return { text: this.state.signed(d), neg: d < 0, pos: d > 0 };
  });

  protected resetTimer(): void {
    if (confirm(this.i18n.t('timer.resetConfirm'))) this.timer.reset();
  }

  protected async exportCsv(): Promise<void> {
    const file = await this.timer.exportCsv().catch(() => null);
    if (file === null) return; // the warning below the buttons explains it
    this.state.toast.set(this.i18n.t('timer.saved', { file }));
    setTimeout(() => this.state.toast.set(''), 3500);
  }

  private buildExportInput(): ProgressExportInput {
    const run = this.timer.run();
    const all = this.data.allSteps();
    const cur = this.guide.current();
    const curPos = cur ? all.findIndex((s) => s.id === cur.id) : -1;
    const finished = this.guide.finished();

    const splits: ProgressExportActSplit[] = this.state.perfActs().map((a) => ({
      act: a.act,
      label: this.i18n.actLabel(a.act),
      seconds: a.secs,
      formatted: a.time,
      doneSteps: a.done,
      totalSteps: a.total,
      recordSeconds: a.rec > 0 ? a.rec : undefined,
      recordFormatted: a.rec > 0 ? a.recTime : undefined,
      diffFormatted: a.comparable ? a.diff : undefined,
    }));

    const bonuses = this.data
      .bonuses()
      .map((b) => {
        const { doneId } = this.rewards.stepsOfBonus(b);
        const donePos = all.findIndex((s) => s.id === doneId);
        return {
          act: b.act,
          completed: donePos >= 0 && (donePos < curPos || finished),
          title: this.data.localize(b.title),
          where: this.data.localize(b.where),
          category: b.cat,
          value: b.value,
        };
      });

    return {
      exportedAt: new Date().toISOString(),
      lang: this.i18n.lang() === 'en' ? 'en' : 'pt-BR',
      character: {
        name: run?.character || this.log.character() || '',
        className: this.log.className(),
        level: this.log.level(),
        currentArea: this.state.areaName(this.log.areaId() ?? undefined),
        currentAct: this.guide.currentAct(),
      },
      run: {
        id: run?.id ?? null,
        startedAt: run?.startedAt ?? null,
        finished: !!run?.finished || this.guide.finished(),
        totalSeconds: this.timer.totalSeconds(),
        totalFormatted: this.timer.totalLabel(),
        deaths: run?.deaths ?? 0,
        stepsDone: this.state.stepsDone(),
        stepsTotal: this.guide.steps().length,
      },
      splits,
      bonuses,
    };
  }

  protected async copyMarkdown(): Promise<void> {
    const md = formatProgressMarkdown(this.buildExportInput());
    await bridge.clipboard.write(md);
    this.state.toast.set(this.i18n.t('timer.markdownCopied'));
    setTimeout(() => this.state.toast.set(''), 3500);
  }

  protected exportJson(): void {
    const input = this.buildExportInput();
    const file = buildProgressJsonFilename(input.character.name, input.exportedAt);
    const json = formatProgressJson(input);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.state.toast.set(this.i18n.t('timer.jsonSaved', { file }));
    setTimeout(() => this.state.toast.set(''), 3500);
  }

  protected openFolder(): void {
    void bridge.files.openExports();
  }
}
