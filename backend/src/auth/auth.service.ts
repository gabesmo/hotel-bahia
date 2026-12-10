import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { rethrowDbError } from '../common/db-errors.js';
import { Role } from '../common/enums.js';
import { User } from '../users/user.entity.js';
import type { LoginDto, RegisterDto } from './auth.dto.js';

// Hash de relleno: se compara aunque el usuario no exista para no filtrar por tiempo de respuesta.
const DUMMY_HASH = bcrypt.hashSync('relleno-para-igualar-tiempos', 10);

export interface AuthResult {
  accessToken: string;
  user: { id: string; email: string; name: string; role: Role };
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.users.findOne({ where: { email: dto.email.toLowerCase() } });
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new UnauthorizedException('Credenciales inválidas');
    return this.issue(user);
  }

  /** Registro público: siempre crea un Huésped. Recepción y Admin los crea un Admin/seed. */
  async register(dto: RegisterDto): Promise<AuthResult> {
    const passwordHash = await bcrypt.hash(dto.password, 10);
    try {
      const user = await this.users.save(
        this.users.create({
          email: dto.email.toLowerCase(),
          name: dto.name,
          passwordHash,
          role: Role.GUEST,
        }),
      );
      return this.issue(user);
    } catch (error) {
      rethrowDbError(error, { unique: 'Ya existe una cuenta con ese correo' });
    }
  }

  private async issue(user: User): Promise<AuthResult> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    return {
      accessToken,
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    };
  }
}
