<script lang="ts">
  import { Mail, Link2, Shield, Users, Calendar, ArrowRight } from 'lucide-svelte';
  import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, Button } from '../ui';
  import { appStore } from '../../store.svelte';
  
  const CONTACT_EMAIL = 'lucasprett129@gmail.com';
</script>

<div class="min-h-screen bg-background flex items-center justify-center p-4">
  <div class="w-full max-w-md space-y-6">
    <!-- Logo/Title -->
    <div class="text-center space-y-4">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
        <Calendar class="h-8 w-8 text-primary" />
      </div>
      <div>
        <h1 class="text-3xl font-bold tracking-tight">Escala IBC</h1>
        <p class="text-muted-foreground mt-2">
          Gerencie escalas e solicitações de forma simples e segura
        </p>
      </div>
    </div>

    <!-- Features -->
    <div class="space-y-4">
      <Card>
        <CardContent className="pt-6">
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="flex items-start space-x-3">
              <Shield class="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div>
                <h3 class="font-medium">Acesso Seguro</h3>
                <p class="text-sm text-muted-foreground">
                  Convite individual com token criptografado
                </p>
              </div>
            </div>
            <div class="flex items-start space-x-3">
              <Users class="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div>
                <h3 class="font-medium">Duas Visões</h3>
                <p class="text-sm text-muted-foreground">
                  Suporte vê contagens, membros veem nomes
                </p>
              </div>
            </div>
            <div class="flex items-start space-x-3">
              <Calendar class="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div>
                <h3 class="font-medium">Mobile First</h3>
                <p class="text-sm text-muted-foreground">
                  Funciona perfeitamente no celular
                </p>
              </div>
            </div>
            <div class="flex items-start space-x-3">
              <Link2 class="h-5 w-5 text-primary mt-0.5 shrink-0" />
              <div>
                <h3 class="font-medium">Solicitações</h3>
                <p class="text-sm text-muted-foreground">
                  Pedidos de evento e movimentações
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- How to connect -->
      <Card className="border-primary/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 class="h-5 w-5" />
            Como conectar
          </CardTitle>
          <CardDescription>
            Receba seu link de convite personalizado e acesse em segundos
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div class="space-y-3 text-sm">
            <div class="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
              <span class="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-medium">1</span>
              <div>
                <p class="font-medium">Receba o convite</p>
                <p class="text-muted-foreground">O administrador envia seu link pessoal por e-mail ou WhatsApp</p>
              </div>
            </div>
            <div class="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
              <span class="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-medium">2</span>
              <div>
                <p class="font-medium">Abra no navegador</p>
                <p class="text-muted-foreground">O app detecta o convite e configura tudo automaticamente</p>
              </div>
            </div>
            <div class="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
              <span class="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-medium">3</span>
              <div>
                <p class="font-medium">Pronto!</p>
                <p class="text-muted-foreground">Sua escala e solicitações aparecem na hora</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <!-- Contact -->
      <Card className="border-green-500/20 bg-green-500/5">
        <CardContent className="pt-6">
          <div class="flex items-center gap-3">
            <Mail class="h-6 w-6 text-green-600 shrink-0" />
            <div class="flex-1">
              <p class="font-medium text-green-800 dark:text-green-200">
                Precisa de ajuda ou não tem convite?
              </p>
              <p class="text-sm text-green-700 dark:text-green-300">
                Entre em contato com o administrador:
              </p>
              <a 
                href={`mailto:${CONTACT_EMAIL}`}
                class="text-sm underline text-green-700 dark:text-green-300 hover:text-green-900 dark:hover:text-green-100 break-all"
              >
                {CONTACT_EMAIL}
              </a>
            </div>
            <Button 
              variant="outline" 
              size="sm"
              href={`mailto:${CONTACT_EMAIL}`}
              className="shrink-0"
            >
              <Mail class="h-4 w-4 mr-1" />
              Contatar
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>

    <!-- Footer -->
    <p class="text-center text-xs text-muted-foreground">
      Aplicativo estático hospedado no GitHub Pages · 
      Backend no Google Apps Script + Sheets
    </p>
  </div>
</div>