#!/usr/bin/env bash
# Valida o que o app entrega, deploy/base, contra os schemas do Kubernetes (kubeconform) e boas práticas
# (kube-linter). O resto (banco, Ingress, login) é da plataforma do homelab e é validado lá.
# A base usa a imagem placeholder `app-image`; a validação põe uma tag num overlay temporário, para o
# kube-linter julgar a imagem como ela vai rodar.
# Os schemas são baixados na primeira execução e ficam em cache em .cache/kubeconform.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly REPO_ROOT
# Mesma minor do k3s do cluster (ansible/group_vars/all/main.yaml no Bemesko/homelab)
readonly KUBERNETES_VERSION="1.37.0"
readonly CACHE_DIR="${REPO_ROOT}/.cache/kubeconform"

mkdir -p "${CACHE_DIR}"

tmp="$(mktemp -d "${REPO_ROOT}/deploy/.validar-XXXXXX")"
trap 'rm -rf "${tmp}"' EXIT
cat >"${tmp}/kustomization.yaml" <<'YAML'
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../base
images:
  - name: app-image
    newName: ghcr.io/bemesko/grocery-ops
    newTag: validar
YAML

rendered="$(kustomize build "${tmp}")"
kubeconform -strict -summary \
  -kubernetes-version "${KUBERNETES_VERSION}" \
  -cache "${CACHE_DIR}" \
  -schema-location default - <<<"${rendered}"
kube-linter lint --config "${REPO_ROOT}/.kube-linter.yaml" - <<<"${rendered}"
