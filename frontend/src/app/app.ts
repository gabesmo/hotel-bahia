import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ApiService } from './core/api.service';
import { AppConfigService } from './core/app-config.service';
import { AuthService } from './core/auth.service';
import { ROLE_LABEL, type VersionInfo } from './core/models';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
})
export class App implements OnInit {
  protected readonly auth = inject(AuthService);
  protected readonly config = inject(AppConfigService);
  private readonly api = inject(ApiService);

  protected readonly roleLabel = ROLE_LABEL;
  protected readonly apiVersion = signal<VersionInfo | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      this.apiVersion.set(await this.api.version());
    } catch {
      this.apiVersion.set(null);
    }
  }

  protected short(commit: string): string {
    return commit.slice(0, 7);
  }
}
