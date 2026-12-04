import { httpResource } from '@angular/common/http';
import { Component } from '@angular/core';
import { Asset, IMPORTANCE_WORDS } from '../../../shared/models/asset';

const API = '/api/v1';

@Component({
  imports: [],
  selector: 'app-software-list',
  templateUrl: './software-list.html',
})
export class SoftwareList {
  protected importanceWords = IMPORTANCE_WORDS;

  protected software = httpResource<Asset[]>(() => `${API}/users/me/assets`);
}
